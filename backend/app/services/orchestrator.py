import re
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.admin_resource import AdminResource
from sqlalchemy import select
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.media_processing.media_service import MediaService
from backend.app.services.assignment_detection.detection_service import DetectionService
from backend.app.services.assignment_extraction.extraction_service import ExtractionService
from backend.app.services.assignment_review.review_service import ReviewService
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.app.services.admin_commands.command_service import AdminCommandService
from backend.app.services.student_commands.student_command_service import StudentCommandService
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.services.ai_usage_context import ai_usage_scope, feature_is_enabled
from backend.app.services import class_signup_service
from backend.app.services.group_directory import group_directory
from backend.app.services.command_links import bot_number, link
from backend.app.services.class_routing import class_group_for_course

logger = logging.getLogger(__name__)


class WhatsAppOrchestrator:
    def __init__(
        self,
        media_service: Optional[MediaService] = None,
        detection_service: Optional[DetectionService] = None,
        extraction_service: Optional[ExtractionService] = None,
        review_service: Optional[ReviewService] = None,
        publishing_service: Optional[PublishingService] = None,
        deadline_service: Optional[DeadlineService] = None,
        admin_command_service: Optional[AdminCommandService] = None,
        student_command_service: Optional[StudentCommandService] = None,
        gateway_client: Optional[WhatsAppGatewayClient] = None,
    ):
        self.gateway_client = gateway_client or WhatsAppGatewayClient()
        self.deadline_service = deadline_service or DeadlineService()
        self.media_service = media_service or MediaService()
        self.detection_service = detection_service or DetectionService()
        self.extraction_service = extraction_service or ExtractionService(
            deadline_service=self.deadline_service
        )
        self.publishing_service = publishing_service or PublishingService(
            gateway_client=self.gateway_client,
            deadline_service=self.deadline_service,
        )
        self.review_service = review_service or ReviewService(
            gateway_client=self.gateway_client,
            publishing_service=self.publishing_service,
            deadline_service=self.deadline_service,
        )
        self.admin_command_service = admin_command_service or AdminCommandService(
            review_service=self.review_service,
            deadline_service=self.deadline_service,
        )
        self.student_command_service = student_command_service or StudentCommandService(
            deadline_service=self.deadline_service
        )

    _ASK_WORDS = re.compile(r"\b(assignment|homework|deadline|due|submit|submission|question|where|what|when|which|send|resend|repost)\b", re.I)

    @classmethod
    def _asks_about_assignment(cls, text: str) -> bool:
        clean = (text or "").strip()
        if not clean or len(clean) > 200 or clean[:1] in "/!":
            return False
        asking = "?" in clean or bool(re.search(r"\b(anyone|who has|please (send|resend|repost)|drop|share)\b", clean, re.I))
        return asking and bool(cls._ASK_WORDS.search(clean)) and bool(re.search(r"assignment|homework|deadline|due|submit|submission|question|project|test|quiz", clean, re.I))

    async def handle_incoming_message(
        self,
        payload: IncomingWhatsAppWebhook,
        session: AsyncSession,
    ) -> dict:
        if not await feature_is_enabled(session, "whatsapp_ingestion"):
            return {"status": "ignored", "reason": "whatsapp_ingestion_disabled"}
        assignment_repo = AssignmentRepository(session)
        admin_repo = AdminRepository(session)
        notification_repo = NotificationRepository(session)

        # 1. Duplicate check
        if await assignment_repo.is_source_processed(payload.messageId, payload.chatJid):
            logger.info(f"Message {payload.messageId} already processed. Skipping.")
            return {"status": "skipped", "reason": "already_processed"}

        # Group intake is limited to the configured legacy group and explicitly
        # registered class groups. Class records are admin-managed, not user input.
        monitored_groups = {settings.CLASS_GROUP_JID} if settings.CLASS_GROUP_JID else set()
        class_rows = (await session.execute(select(AdminResource).where(
            AdminResource.kind == "classes", AdminResource.status == "active"
        ))).scalars().all()
        monitored_groups.update(
            str((row.data or {}).get("group_jid", "")).strip()
            for row in class_rows
            if (row.data or {}).get("group_jid")
        )
        if payload.isGroup and payload.chatJid not in monitored_groups:
            code = class_signup_service.match_link_code(payload.full_text)
            if code:  # a course rep linking a new group with their sign-up code
                if await group_directory.is_group_admin(self.gateway_client, payload.chatJid, payload.senderJid) is False:
                    await self.gateway_client.send_text(
                        to=payload.chatJid,
                        text="Only a group admin can link Chirp to this group. Please ask an admin to send the code.",
                        quoted_message_id=payload.messageId,
                    )
                    return {"status": "link_rejected", "reason": "not_group_admin"}
                signup, reply = await class_signup_service.link_group(session, code, payload.chatJid)
                if signup is not None:
                    await session.commit()
                await self.gateway_client.send_text(to=payload.chatJid, text=reply, quoted_message_id=payload.messageId)
                return {"status": "class_linked" if signup is not None else "link_rejected"}
            logger.info(
                f"Ignoring message {payload.messageId} from non-target group {payload.chatJid} "
                f"(configured target: {settings.CLASS_GROUP_JID})"
            )
            return {"status": "ignored", "reason": "unmonitored_group"}

        # 2. Convert timestamp
        source_ts = datetime.fromtimestamp(payload.timestamp, tz=timezone.utc)

        text_content = payload.full_text

        # 2b. A classmate asks about an assignment Chirp announced recently: point them to that message, don't repeat it.
        if payload.isGroup and not payload.media and not payload.isForwarded and self._asks_about_assignment(text_content):
            code = re.search(r"\b([A-Za-z]{2,4})\s?(\d{3,4})\b", text_content)
            announced = await assignment_repo.recently_announced(
                payload.chatJid, datetime.now(timezone.utc) - timedelta(hours=36),
                course_code=f"{code.group(1)}{code.group(2)}" if code else None)
            if announced:
                who = payload.senderJid.partition("@")[0]
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=f"@{who} it's in the message above ⬆️ ({announced.course_code}: due {self.deadline_service.format_deadline_for_display(announced.deadline_at)}).",
                    quoted_message_id=announced.last_announced_message_id,
                    quoted_text=f"{announced.course_code} {announced.title}",
                    mentions=[payload.senderJid],
                )
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid, sender_name=payload.senderName,
                    is_group=True, is_forwarded=False, raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                await session.commit()
                return {"status": "pointed_to_announcement", "assignment_id": announced.id}

        # 3. Handle Admin commands and Student queries in private chat
        if not payload.isGroup:
            is_admin = await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list)
            # Admins of a class group Chirp is in are recognised too, but only for that class.
            class_scope: set = set()
            if not is_admin:
                class_scope = await group_directory.admin_groups(self.gateway_client, payload.senderJid, monitored_groups)
                if not class_scope and payload.senderJid.endswith("@lid"):
                    logger.warning(
                        f"Private message from WhatsApp privacy id {payload.senderJid}, which matches no administrator. "
                        "If this is an admin, add this id under Users & Classes."
                    )
            can_command = is_admin or bool(class_scope)
            if can_command and (self.admin_command_service.is_command(text_content) or (0 < len(text_content.strip()) <= 40 and not payload.media and not payload.isForwarded and not self.student_command_service.is_student_query(text_content, is_forwarded=payload.isForwarded))):
                if self.admin_command_service.is_command(text_content):
                    reply_text = await self.admin_command_service.handle_command(
                        sender_jid=payload.senderJid,
                        text=text_content,
                        assignment_repo=assignment_repo,
                        admin_repo=admin_repo,
                        notification_repo=notification_repo,
                        class_scope=None if is_admin else class_scope,
                    )
                else:
                    number = await bot_number()
                    where = "Chirp admin" if is_admin else "group admin of a class Chirp serves"
                    reply_text = (
                        f"👋 Hi! I'm Chirp. You're recognised as a {where}.\n\n"
                        "I track assignments posted in your class group. Send me an assignment (text, photo or file) and "
                        "I'll save it and remind the class a day before it's due.\n\n"
                        f"👉 Tap for commands: {link(number, '/help')}\n"
                        f"👉 Tap to review pending: {link(number, '/pending')}"
                    )
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=reply_text,
                    quoted_message_id=payload.messageId,
                )
                await assignment_repo.create_source(
                    message_id=payload.messageId,
                    chat_jid=payload.chatJid,
                    sender_jid=payload.senderJid,
                    sender_name=payload.senderName,
                    is_group=payload.isGroup,
                    is_forwarded=payload.isForwarded,
                    raw_text=payload.text,
                    raw_caption=payload.caption,
                    source_timestamp=source_ts,
                )
                await session.commit()
                return {"status": "command_handled"}

            elif not is_admin and not payload.media and self.student_command_service.is_student_query(text_content, is_forwarded=payload.isForwarded):
                student_reply = await self.student_command_service.handle_query(
                    sender_jid=payload.senderJid,
                    text=text_content,
                    assignment_repo=assignment_repo,
                )
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=student_reply,
                    quoted_message_id=payload.messageId,
                )
                await session.commit()
                return {"status": "student_query_answered"}

        # 4. Process Media if present
        saved_file_url = None
        saved_storage_path = None
        extracted_doc_text = None
        media_result = None

        if payload.media:
            try:
                media_result = await self.media_service.process_incoming_media(payload.media)
                saved_file_url = media_result.file_url
                saved_storage_path = media_result.storage_path
                extracted_doc_text = media_result.extracted_text
            except Exception as e:
                logger.error(f"Error processing media for message {payload.messageId}: {str(e)}")

        # 4b. Multi-image debouncing & grouping with ambiguity detection
        if payload.media and saved_file_url and saved_storage_path:
            recent_pending = await assignment_repo.find_recent_pending_from_sender(
                sender_jid=payload.senderJid,
                chat_jid=payload.chatJid,
                window_seconds=10,
            )
            if recent_pending:
                has_text = bool(text_content and text_content.strip())
                conflicting_course = False
                if has_text and recent_pending.course_code:
                    recent_clean = re.sub(r"\s+", "", recent_pending.course_code).upper()
                    found_courses = re.findall(r"\b[A-Za-z]{2,4}\s*\d{3,4}\b", text_content)
                    for found in found_courses:
                        found_clean = re.sub(r"\s+", "", found).upper()
                        if found_clean != recent_clean:
                            conflicting_course = True
                            break

                if not conflicting_course:
                    source_record = await assignment_repo.create_source(
                        message_id=payload.messageId,
                        chat_jid=payload.chatJid,
                        sender_jid=payload.senderJid,
                        sender_name=payload.senderName,
                        is_group=payload.isGroup,
                        is_forwarded=payload.isForwarded,
                        raw_text=payload.text,
                        raw_caption=payload.caption,
                        source_timestamp=source_ts,
                        assignment_id=recent_pending.id,
                    )
                    await assignment_repo.add_attachment(
                        assignment_id=recent_pending.id,
                        source_id=source_record.id,
                        file_name=payload.media.fileName or "additional_attachment",
                        file_url=saved_file_url,
                        storage_path=saved_storage_path,
                        mime_type=payload.media.mimeType,
                        file_size=payload.media.fileSize,
                        extracted_text=extracted_doc_text,
                    )
                    if has_text:
                        recent_pending.description += f"\n\n[Additional Note]:\n{text_content}"

                    await assignment_repo.log_audit(
                        assignment_id=recent_pending.id,
                        action="attachment_grouped",
                        actor_jid=payload.senderJid,
                        new_state={"source_message_id": payload.messageId},
                    )
                    await session.commit()
                    logger.info(
                        f"Grouped media message {payload.messageId} into pending assignment {recent_pending.short_code}"
                    )
                    return {
                        "status": "media_grouped",
                        "assignment_id": recent_pending.id,
                        "short_code": recent_pending.short_code,
                    }

        # 5. Detect Assignment Intent
        try:
            with ai_usage_scope(session):
                classification = await self.detection_service.detect_assignment_intent(
                    text=(text_content or (extracted_doc_text or "")[:2000]),
                    has_media=bool(payload.media),
                )
        except Exception as e:
            logger.error(f"Classification failed for message {payload.messageId}: {str(e)}")
            lower_text = text_content.lower() if text_content else ""
            keywords = ["assignment", "homework", "due date", "submission", "deadline", "submit", "project"]
            is_candidate = bool(payload.media) or any(k in lower_text for k in keywords)
            classification = AssignmentClassification(
                is_assignment_candidate=is_candidate,
                classification_type="new_assignment" if is_candidate else "ordinary_conversation",
                confidence=0.0,
                reasoning=f"AI classification failed; heuristic fallback applied: {str(e)}",
            )

        logger.info(
            f"Classification for message {payload.messageId}: type={classification.classification_type}, "
            f"confidence={classification.confidence}, candidate={classification.is_assignment_candidate}"
        )

        if not classification.is_assignment_candidate:
            # Ordinary conversation -> ignore
            await session.commit()
            return {"status": "ignored", "reason": "ordinary_conversation"}

        # 6. Check if it's an update / cancellation to an existing assignment
        if classification.classification_type in ["deadline_update", "cancellation", "clarification"]:
            matched_assignment = None
            if classification.related_course_code:
                matched_assignment = await assignment_repo.find_matching_active_assignment(
                    classification.related_course_code
                )

            if matched_assignment:
                if classification.classification_type == "deadline_update":
                    new_dt, clarif = self.deadline_service.parse_deadline(text_content)
                    if new_dt:
                        matched_assignment.deadline_at = new_dt
                        matched_assignment.deadline_clarification_needed = clarif
                        matched_assignment.status = AssignmentStatus.UPDATED
                        await session.flush()

                        # Reschedule reminders
                        await notification_repo.cancel_for_assignment(matched_assignment.id)
                        reminder_time = self.deadline_service.calculate_reminder_time(new_dt)
                        if reminder_time:
                            await notification_repo.create_notification(
                                notification_type="reminder_24h",
                                target_jid=matched_assignment.target_group_jid or settings.CLASS_GROUP_JID,
                                scheduled_for=reminder_time,
                                assignment_id=matched_assignment.id,
                            )

                        # Announce update to group
                        update_msg = self.publishing_service.format_update_announcement(
                            matched_assignment,
                            f"Deadline extended/modified to: {self.deadline_service.format_deadline_for_display(new_dt)}"
                        )
                        await self.gateway_client.send_text(
                            to=matched_assignment.target_group_jid or settings.CLASS_GROUP_JID,
                            text=update_msg,
                        )

                        await assignment_repo.log_audit(
                            assignment_id=matched_assignment.id,
                            action="deadline_update",
                            actor_jid=payload.senderJid,
                            new_state={"new_deadline": str(new_dt)},
                        )

                elif classification.classification_type == "cancellation":
                    matched_assignment.status = AssignmentStatus.CANCELLED
                    await notification_repo.cancel_for_assignment(matched_assignment.id)
                    cancel_msg = (
                        f"⚠️ *ASSIGNMENT CANCELLED*\n\n"
                        f"The assignment for *{matched_assignment.course_code} - {matched_assignment.title}* "
                        f"has been cancelled.\nNo submission is required."
                    )
                    await self.gateway_client.send_text(
                        to=matched_assignment.target_group_jid or settings.CLASS_GROUP_JID,
                        text=cancel_msg,
                    )
                    await assignment_repo.log_audit(
                        assignment_id=matched_assignment.id,
                        action="cancelled",
                        actor_jid=payload.senderJid,
                    )

                # Record source
                await assignment_repo.create_source(
                    message_id=payload.messageId,
                    chat_jid=payload.chatJid,
                    sender_jid=payload.senderJid,
                    sender_name=payload.senderName,
                    is_group=payload.isGroup,
                    is_forwarded=payload.isForwarded,
                    raw_text=payload.text,
                    raw_caption=payload.caption,
                    source_timestamp=source_ts,
                    assignment_id=matched_assignment.id,
                )
                await session.commit()
                return {"status": "updated_existing_assignment", "assignment_id": matched_assignment.id}

        # 7. New Assignment Flow
        media_b64 = payload.media.dataBase64 if payload.media else None
        mime = payload.media.mimeType if payload.media else None

        # For scanned PDFs where digital text is absent, supply rendered page images for vision models
        if media_result and media_result.is_scanned and media_result.rendered_images:
            media_b64 = media_result.rendered_images[0]
            mime = "image/jpeg"

        # Text already read locally (PDF text or Tesseract OCR): do not spend vision tokens on the file.
        if media_result and not media_result.vision_needed and extracted_doc_text:
            media_b64 = None
            mime = None

        try:
            with ai_usage_scope(session):
                extracted_info, deadline_utc, needs_clarif = await self.extraction_service.extract(
                    text=text_content,
                    media_base64=media_b64,
                    mime_type=mime,
                    extracted_doc_text=extracted_doc_text,
                )
        except Exception as e:
            logger.error(f"Extraction failed for message {payload.messageId}: {str(e)}. Surfacing for manual admin review.")
            extracted_info = ExtractedAssignmentInfo(
                course_code="MANUAL_REVIEW",
                course_title="AI Extraction Error",
                assignment_title=f"Unparsed Assignment from {payload.senderName or payload.senderJid}",
                description=f"Automated AI extraction failed ({type(e).__name__}: {str(e)}).\n\nOriginal Text:\n{text_content}",
                questions=[],
                submission_instructions="Please edit or verify this assignment manually via /edit or the admin panel.",
                deadline_iso=None,
                deadline_clarification_needed=True,
                confidence=0.0,
            )
            deadline_utc = None
            needs_clarif = True

        assignment = await assignment_repo.create_assignment(
            course_code=extracted_info.course_code,
            course_title=extracted_info.course_title,
            title=extracted_info.assignment_title,
            description=extracted_info.description,
            questions=extracted_info.questions,
            deadline_at=deadline_utc,
            deadline_clarification_needed=needs_clarif,
            submission_instructions=extracted_info.submission_instructions,
            target_group_jid=(payload.chatJid if payload.isGroup else await class_group_for_course(session, extracted_info.course_code)),
            status=AssignmentStatus.PENDING_REVIEW,
        )

        # Record source
        source_record = await assignment_repo.create_source(
            message_id=payload.messageId,
            chat_jid=payload.chatJid,
            sender_jid=payload.senderJid,
            sender_name=payload.senderName,
            is_group=payload.isGroup,
            is_forwarded=payload.isForwarded,
            raw_text=payload.text,
            raw_caption=payload.caption,
            source_timestamp=source_ts,
            assignment_id=assignment.id,
        )

        # Record attachment if any
        if payload.media and saved_file_url and saved_storage_path:
            await assignment_repo.add_attachment(
                assignment_id=assignment.id,
                source_id=source_record.id,
                file_name=payload.media.fileName or "attachment",
                file_url=saved_file_url,
                storage_path=saved_storage_path,
                mime_type=payload.media.mimeType,
                file_size=payload.media.fileSize,
                extracted_text=extracted_doc_text,
            )

        await assignment_repo.log_audit(
            assignment_id=assignment.id,
            action="detected",
            actor_jid=payload.senderJid,
            new_state={"confidence": extracted_info.confidence},
        )

        await session.commit()

        # An admin who hands Chirp an assignment in private has already reviewed it: save, publish and schedule the reminder.
        known_groups = {g.get('jid') for g in (await group_directory.groups(self.gateway_client) or [])} if not payload.isGroup else set()
        if not payload.isGroup and assignment.target_group_jid in known_groups and not needs_clarif:
            sender_is_admin = await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list)
            if not sender_is_admin:
                sender_is_admin = assignment.target_group_jid in await group_directory.admin_groups(
                    self.gateway_client, payload.senderJid, {assignment.target_group_jid})
            if sender_is_admin:
                ok, note = await self.review_service.approve_assignment(
                    identifier=assignment.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, notification_repo=notification_repo)
                await session.commit()
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=f"{note}\n\nI'll remind the class a day before it's due. To change something: `/edit {assignment.short_code} title=... deadline=YYYY-MM-DD`",
                    quoted_message_id=payload.messageId)
                return {"status": "published_for_admin" if ok else "queued_for_review", "assignment_id": assignment.id,
                        "short_code": assignment.short_code, "course": assignment.course_code}

        # Send private review notification to administrators
        await self.review_service.notify_admins_for_review(
            assignment=assignment,
            admin_repo=admin_repo,
        )

        # If forwarded privately by a student, send receipt acknowledgement
        if not payload.isGroup:
            is_admin = await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list)
            if not is_admin:
                ack_msg = (
                    f"📥 *Assignment Received*\n\n"
                    f"Thanks for forwarding! The assignment for *{assignment.course_code}* "
                    f"has been queued for review by the class administrator."
                )
                try:
                    await self.gateway_client.send_text(
                        to=payload.chatJid,
                        text=ack_msg,
                        quoted_message_id=payload.messageId,
                    )
                except Exception as e:
                    logger.warning(f"Failed to send acknowledgement to private sender {payload.senderJid}: {str(e)}")

        return {
            "status": "queued_for_review",
            "assignment_id": assignment.id,
            "short_code": assignment.short_code,
            "course": assignment.course_code,
        }
