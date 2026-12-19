import base64
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.attachment import Attachment
from backend.app.models.notification import NotificationType
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.integrations.storage.base import StorageProvider
from backend.app.integrations.storage.factory import get_storage_provider
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository

logger = logging.getLogger(__name__)

MAX_MEDIA_BYTES = 25 * 1024 * 1024  # 25 MB max media size


class PublishingService:
    def __init__(
        self,
        gateway_client: Optional[WhatsAppGatewayClient] = None,
        deadline_service: Optional[DeadlineService] = None,
        storage_provider: Optional[StorageProvider] = None,
    ):
        self.gateway_client = gateway_client or WhatsAppGatewayClient()
        self.deadline_service = deadline_service or DeadlineService()
        self.storage_provider = storage_provider or get_storage_provider()

    async def _resolve_media_payload(self, attachment: Attachment) -> Tuple[Optional[str], Optional[str]]:
        """
        Resolves media content for gateway dispatch.
        Returns: (file_url, media_base64)
        Raises ValueError if local file is missing, empty, or exceeds payload limit.
        """
        # If public remote URL (e.g. Supabase Storage public URL)
        if attachment.file_url and attachment.file_url.startswith(("http://", "https://")):
            return attachment.file_url, None

        # Local storage: read file bytes and encode to Base64
        file_bytes = await self.storage_provider.read_file(attachment.storage_path)
        if not file_bytes:
            raise ValueError(
                f"Cannot publish attachment '{attachment.file_name}': file content not found at '{attachment.storage_path}'"
            )

        if len(file_bytes) > MAX_MEDIA_BYTES:
            raise ValueError(
                f"Attachment '{attachment.file_name}' exceeds maximum WhatsApp payload size "
                f"({len(file_bytes)} bytes > {MAX_MEDIA_BYTES} bytes)"
            )

        media_base64 = base64.b64encode(file_bytes).decode("ascii")
        return None, media_base64

    def format_announcement(self, assignment: Assignment) -> str:
        course_line = f"{assignment.course_code}"
        if assignment.course_title:
            course_line += f" – {assignment.course_title}"

        deadline_str = self.deadline_service.format_deadline_for_display(assignment.deadline_at)

        # Format questions/instructions
        instructions_content = assignment.description.strip()
        if assignment.questions and len(assignment.questions) > 0:
            formatted_q = []
            for idx, q in enumerate(assignment.questions):
                clean_q = q.strip()
                if not any(clean_q.startswith(prefix) for prefix in [f"{idx+1}.", f"{idx+1})", "-", "*"]):
                    clean_q = f"{idx + 1}. {clean_q}"
                formatted_q.append(clean_q)
            instructions_content += "\n\n" + "\n".join(formatted_q)

        submission = assignment.submission_instructions or "As specified by your lecturer."

        attachment_note = ""
        if assignment.attachments and len(assignment.attachments) > 0:
            attachment_note = "\n📎 *Original Assignment:* Attached.\n"

        reminder_note = "⏰ A reminder will be sent before the submission deadline."
        if not assignment.deadline_at or assignment.deadline_clarification_needed:
            reminder_note = "⏰ Reminder will be scheduled once the deadline is confirmed."
        else:
            due = assignment.deadline_at if assignment.deadline_at.tzinfo else assignment.deadline_at.replace(tzinfo=timezone.utc)
            if timedelta(0) < due - datetime.now(timezone.utc) <= timedelta(hours=settings.DEFAULT_REMINDER_HOURS):
                reminder_note = "⏰ Due soon, so please plan to submit on time."

        message = (
            f"📚 *NEW ASSIGNMENT*\n\n"
            f"*Course:* {course_line}\n\n"
            f"*Assignment:* {assignment.title}\n\n"
            f"*Instructions:*\n{instructions_content}\n\n"
            f"*Submission Deadline:* {deadline_str}\n\n"
            f"*Submission Instructions:* {submission}\n"
            f"{attachment_note}\n"
            f"{reminder_note}\n\n"
            f"Please start early!"
        )
        return message.strip()

    def format_reminder_header(self, assignment: Assignment) -> str:
        course_line = f"{assignment.course_code}"
        if assignment.course_title:
            course_line += f" – {assignment.course_title}"
        deadline_str = self.deadline_service.format_deadline_for_display(assignment.deadline_at)
        return (
            f"⏰ *ASSIGNMENT REMINDER*\n\n"
            f"*Course:* {course_line}\n"
            f"*Deadline:* {deadline_str}\n\n"
            f"The assignment is below, and the deadline is close. Please submit on time."
        )

    def format_reminder_questions(self, assignment: Assignment) -> str:
        parts = [f"*{assignment.title}*"]
        if assignment.questions:
            parts.append("\n".join(
                q.strip() if q.strip()[:2].rstrip(".)").isdigit() else f"{i}. {q.strip()}"
                for i, q in enumerate(assignment.questions, 1)
            ))
        elif assignment.description:
            parts.append(assignment.description.strip())
        if assignment.submission_instructions:
            parts.append(f"_Submit: {assignment.submission_instructions.strip()}_")
        return "\n\n".join(parts)

    async def send_reminder(self, assignment: Assignment, group_jid: str) -> Optional[str]:
        """One reminder in the group: course and deadline first, then the questions (text), then any images or files.

        Returns the id of the first message so later questions can point back to it.
        """
        header = await self.gateway_client.send_text(to=group_jid, text=self.format_reminder_header(assignment))
        if not header.get("success"):
            raise RuntimeError(header.get("error") or "Gateway failed to send the reminder")
        first_id = header.get("messageId")
        body = await self.gateway_client.send_text(to=group_jid, text=self.format_reminder_questions(assignment))
        if not body.get("success"):
            logger.warning(f"Reminder questions for {assignment.short_code} were not delivered: {body.get('error')}")
        for att in assignment.attachments or []:
            try:
                url, b64 = await self._resolve_media_payload(att)
                kind = "document" if "pdf" in (att.mime_type or "").lower() or not (att.mime_type or "").startswith("image/") else "image"
                await self.gateway_client.send_media(to=group_jid, media_type=kind, file_url=url, media_base64=b64, file_name=att.file_name)
            except Exception as exc:
                logger.warning(f"Reminder attachment {att.file_name} for {assignment.short_code} was not sent: {exc}")
        return first_id

    def format_update_announcement(self, assignment: Assignment, changed: set) -> str:
        """What the class reads when published work changes: the new facts in plain words, nothing about who edited.

        `changed` names the fields that moved: title, course, description, instructions, deadline.
        """
        course = assignment.course_code
        if assignment.course_title:
            course += f" – {assignment.course_title}"
        deadline = assignment.deadline_at
        due = self.deadline_service.format_deadline_for_display(deadline) if deadline else None

        lines = ["📢 *ASSIGNMENT UPDATE*", "", f"*{course}*", assignment.title]
        if "deadline" in changed:
            lines += ["", f"The deadline is now *{due}*." if due else "The deadline will be announced."]
        if "description" in changed:
            lines += ["", "*What to do:*", assignment.description]
        if "instructions" in changed and assignment.submission_instructions:
            lines += ["", f"*How to submit:* {assignment.submission_instructions}"]
        if "deadline" not in changed and due:
            lines += ["", f"*Deadline:* {due}"]
        return "\n".join(lines).strip()

    async def publish_assignment(
        self,
        assignment: Assignment,
        assignment_repo: AssignmentRepository,
        notification_repo: NotificationRepository,
        target_group_jid: Optional[str] = None,
    ) -> bool:
        group_jid = target_group_jid or assignment.target_group_jid or settings.CLASS_GROUP_JID
        if not group_jid:
            raise RuntimeError("No WhatsApp class group is configured for this assignment")
        message_text = self.format_announcement(assignment)

        published_msg_id = None

        # Check if there are attachments to send
        if assignment.attachments and len(assignment.attachments) > 0:
            # Send primary attachment with caption
            primary_att = assignment.attachments[0]
            media_type = "document" if "pdf" in primary_att.mime_type.lower() else "image"
            file_url, media_base64 = await self._resolve_media_payload(primary_att)

            res = await self.gateway_client.send_media(
                to=group_jid,
                media_type=media_type,
                file_url=file_url,
                media_base64=media_base64,
                file_name=primary_att.file_name,
                caption=message_text,
            )
            if not res.get("success"):
                raise RuntimeError(f"Gateway failed to send primary attachment: {res.get('error')}")
            published_msg_id = res.get("messageId")

            # Send any subsequent attachments
            for extra_att in assignment.attachments[1:]:
                extra_type = "document" if "pdf" in extra_att.mime_type.lower() else "image"
                extra_url, extra_b64 = await self._resolve_media_payload(extra_att)
                sub_res = await self.gateway_client.send_media(
                    to=group_jid,
                    media_type=extra_type,
                    file_url=extra_url,
                    media_base64=extra_b64,
                    file_name=extra_att.file_name,
                    caption=f"📎 Additional attachment for {assignment.course_code} - {assignment.title}",
                )
                if not sub_res.get("success"):
                    logger.warning(f"Gateway failed to send subsequent attachment {extra_att.file_name}: {sub_res.get('error')}")
        else:
            # Send text only
            res = await self.gateway_client.send_text(
                to=group_jid,
                text=message_text,
            )
            if not res.get("success"):
                raise RuntimeError(f"Gateway failed to send announcement: {res.get('error')}")
            published_msg_id = res.get("messageId")

        # Update assignment state
        assignment.status = AssignmentStatus.PUBLISHED
        assignment.published_message_id = published_msg_id
        assignment.published_at = datetime.now(timezone.utc)
        assignment.last_announced_message_id = published_msg_id
        assignment.last_announced_at = assignment.published_at
        await assignment_repo.session.flush()

        await assignment_repo.log_audit(
            assignment_id=assignment.id,
            action="published",
            new_state={"published_message_id": published_msg_id, "group": group_jid},
        )

        # Schedule the 24h reminder if there is a valid deadline. When the deadline is already inside that window the
        # announcement we just posted is the reminder: a second message minutes later would only be noise.
        if assignment.deadline_at and not assignment.deadline_clarification_needed:
            deadline = assignment.deadline_at
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            covered = (self.deadline_service.has_time(deadline)
                       and deadline - datetime.now(timezone.utc) <= timedelta(hours=settings.DEFAULT_REMINDER_HOURS))
            reminder_time = None if covered else self.deadline_service.calculate_reminder_time(deadline)
            if reminder_time:
                # Replaces the reminder prepared while the assignment awaited approval.
                await notification_repo.replace_reminder(assignment.id, group_jid, reminder_time)
            else:
                await notification_repo.cancel_for_assignment(assignment.id)

        return True
