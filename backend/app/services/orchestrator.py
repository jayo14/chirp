import asyncio
import re
import logging
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.models.assignment import AssignmentStatus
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
from backend.app.services.drafting.draft_service import DraftService
from backend.app.services import change_requests, funding_service, printing_service
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.core.exceptions import AIExtractionException
from backend.app.services import ai_alerts, ai_errors, maintenance, runtime_settings
from backend.app.services.ai_usage_context import ai_usage_scope, feature_is_enabled, record_ai_provider_call
from backend.app.services import class_signup_service
from backend.app.services.group_directory import group_directory
from backend.app.services.command_links import bot_number, link
from backend.app.services.class_routing import class_group_for_sender, served_groups
from backend.app.services import chat_format
from backend.app.services.assignment_extraction.splitter import split_message
from backend.app.services.course_resolution import CourseDecision, display_code, known_courses, resolve_course
from backend.app.services.assignment_extraction.heuristics import (
    find_course_codes, has_assignment_substance, heuristic_extract, is_request_for_assignment, looks_like_question,
    normalise_course, worth_classifying, UNKNOWN_COURSE,
)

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
        draft_service: Optional[DraftService] = None,
    ):
        self.draft_service = draft_service or DraftService()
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

        # One burst of messages from one person in one chat is handled in order, so follow-ups find the assignment
        # their first message created. (In-process: run a single backend worker.)
        self._burst_locks: Dict[str, asyncio.Lock] = {}
        self._chatter_replied: Dict[str, float] = {}
        self._maintenance_told: Dict[str, float] = {}
        self._recent_messages: Dict[str, deque] = {}
        self._pending_replies: set[asyncio.Task] = set()

    _GREETING = re.compile(r"^\s*(hi+|hello+|hey+|yo+|hola|sup|good (morning|afternoon|evening)|start|menu|help)\b[\s!.?]*$", re.I)
    _YES = {"yes", "y", "yep", "yeah", "approve", "approved", "ok", "okay", "publish", "confirm", "go ahead", "👍"}
    _NO = {"no", "n", "nope", "reject", "discard", "👎"}
    _APPROVE_ALL = {"yes all", "approve all", "ok all", "okay all", "publish all", "confirm all"}
    _REJECT_ALL = {"reject all", "no all", "clear all", "clear pending", "reject everything", "discard all", "delete all"}
    _ASSIGNMENT_WORDS = re.compile(
        r"assignment|question|problem|project|quiz|test|exercise|homework|submit|submission|deadline|due|attach|take.?home", re.I)

    _ASK_WORDS = re.compile(r"\b(assignment|homework|deadline|due|submit|submission|question|where|what|when|which|send|resend|repost)\b", re.I)

    @classmethod
    def _asks_about_assignment(cls, text: str) -> bool:
        clean = (text or "").strip()
        if not clean or len(clean) > 200 or clean[:1] in "/!":
            return False
        asking = "?" in clean or bool(re.search(r"\b(anyone|who has|please (send|resend|repost)|drop|share)\b", clean, re.I))
        return asking and bool(cls._ASK_WORDS.search(clean)) and bool(re.search(r"assignment|homework|deadline|due|submit|submission|question|project|test|quiz", clean, re.I))

    _NOTICE_GAP_SECONDS = 600
    # Generous enough for an album of photos; far below what a script sends.
    _FLOOD_LIMIT = 30
    _FLOOD_WINDOW_SECONDS = 600

    def _is_flooding(self, payload: IncomingWhatsAppWebhook) -> bool:
        now = time.monotonic()
        cutoff = now - self._FLOOD_WINDOW_SECONDS
        if len(self._recent_messages) > 500:
            self._recent_messages = {k: v for k, v in self._recent_messages.items() if v[-1] > cutoff}
        times = self._recent_messages.setdefault(payload.senderJid, deque(maxlen=self._FLOOD_LIMIT + 1))
        while times and times[0] <= cutoff:
            times.popleft()
        times.append(now)
        return len(times) > self._FLOOD_LIMIT

    async def _is_for_chirp(self, payload: IncomingWhatsAppWebhook) -> bool:
        """In a group, only a command, a mention, a reply to Chirp or a question Chirp would answer counts."""
        text = payload.full_text
        if text.startswith("/") or re.search(r"\bchirp\b", text, re.I):
            return True
        if self._asks_about_assignment(text) or is_request_for_assignment(text):
            return True
        number = await bot_number()
        if not number:
            return False
        quoted = payload.quotedMessage
        return f"@{number}" in text or bool(quoted and quoted.senderJid.split("@")[0].split(":")[0] == number)

    async def _say_under_maintenance(self, payload: IncomingWhatsAppWebhook) -> None:
        """The maintenance notice, at most once per chat every few minutes."""
        if payload.isGroup and not await self._is_for_chirp(payload):
            return
        now = time.monotonic()
        last = self._maintenance_told.get(payload.chatJid)
        if last is not None and now - last < self._NOTICE_GAP_SECONDS:
            return
        self._maintenance_told[payload.chatJid] = now
        await self.gateway_client.send_text(
            to=payload.chatJid, text=maintenance.NOTICE, quoted_message_id=payload.messageId,
            during_maintenance=True)

    async def handle_incoming_message(
        self,
        payload: IncomingWhatsAppWebhook,
        session: AsyncSession,
        *,
        defer_reply: bool = False,
    ) -> dict:
        """Save the message and reply to it.

        With ``defer_reply`` the reply to a new assignment is written after this returns, so the gateway is not kept
        waiting through the quiet period and can deliver the messages queued behind this one.
        """
        key = f"{payload.chatJid}|{payload.senderJid}"
        lock = self._burst_locks.setdefault(key, asyncio.Lock())
        async with lock:
            result = await self._ingest(payload, session)
        if result.pop("_reply_pending", False):
            if defer_reply:
                self._reply_later(payload, async_sessionmaker(session.bind, expire_on_commit=False), dict(result))
            else:
                result = await self._reply_when_settled(payload, session, result)
        if len(self._burst_locks) > 500:
            self._burst_locks = {k: v for k, v in self._burst_locks.items() if v.locked()}
        return result

    async def _reply_when_settled(self, payload: IncomingWhatsAppWebhook, session: AsyncSession, result: dict) -> dict:
        # Outside the burst lock, so the sender's next messages can still merge into this assignment while we wait.
        if settings.REPLY_DEBOUNCE_SECONDS > 0:
            await asyncio.sleep(settings.REPLY_DEBOUNCE_SECONDS)
            session.expire_all()
        return await self._reply_for_new_assignment(payload, session, result)

    def _reply_later(self, payload: IncomingWhatsAppWebhook, sessions: async_sessionmaker, result: dict) -> None:
        async def reply(message: IncomingWhatsAppWebhook) -> None:
            try:
                async with sessions() as session:
                    await self._reply_when_settled(message, session, result)
            except Exception:
                logger.exception(f"Could not reply to message {message.messageId}")

        # The file is already stored and read: do not hold its bytes in memory through the quiet period.
        if payload.media:
            payload = payload.model_copy(update={"media": payload.media.model_copy(update={"dataBase64": ""})})
        task = asyncio.create_task(reply(payload), name=f"reply:{payload.messageId}")
        self._pending_replies.add(task)
        task.add_done_callback(self._pending_replies.discard)

    async def finish_pending_replies(self) -> None:
        """Wait for replies still being written, so a restart does not lose them."""
        await asyncio.gather(*self._pending_replies)

    async def _ingest(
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
        if not payload.isGroup:
            group_directory.learn(payload.senderJid, payload.chatJid)

        # Group intake is limited to the configured legacy group and explicitly
        # registered class groups. Class records are admin-managed, not user input.
        monitored_groups = set(await served_groups(session))
        # 1b. Maintenance: nothing is read or saved. People who are talking to Chirp are told why.
        if (not payload.isGroup or payload.chatJid in monitored_groups) and await maintenance.is_paused(session, payload.chatJid):
            await self._say_under_maintenance(payload)
            return {"status": "ignored", "reason": "maintenance"}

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
                signup, reply = await class_signup_service.link_group(session, code, payload.chatJid, linked_by=payload.senderJid)
                if signup is not None:
                    await session.commit()
                await self.gateway_client.send_text(to=payload.chatJid, text=reply, quoted_message_id=payload.messageId)
                return {"status": "class_linked" if signup is not None else "link_rejected"}
            logger.info(
                f"Ignoring message {payload.messageId} from non-target group {payload.chatJid} "
                f"(configured target: {settings.CLASS_GROUP_JID})"
            )
            return {"status": "ignored", "reason": "unmonitored_group"}

        # 1c. A flood from one person must not run up AI costs or bury admins in cards.
        if self._is_flooding(payload) and not await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list):
            logger.warning(f"Ignoring message {payload.messageId}: its sender is sending too fast")
            return {"status": "ignored", "reason": "sender_rate_limited"}

        # 2. Convert timestamp
        source_ts = datetime.fromtimestamp(payload.timestamp, tz=timezone.utc)

        text_content = payload.full_text

        # 2b. A classmate asks about an assignment Chirp announced recently: point them to that message, don't repeat it.
        asked = self._asks_about_assignment(text_content) or is_request_for_assignment(text_content)
        if payload.isGroup and not payload.media and not payload.isForwarded and asked:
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
            # Nothing announced to point to: a request is not an assignment and Chirp stays quiet in the group.
            if is_request_for_assignment(text_content) and not find_course_codes(text_content):
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid, sender_name=payload.senderName,
                    is_group=True, is_forwarded=False, raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                await session.commit()
                return {"status": "ignored", "reason": "request_without_announcement"}

        # 3. Handle Admin commands and Student queries in private chat
        is_admin = False
        class_scope: set = set()
        can_command = False
        if not payload.isGroup:
            is_admin = await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list)
            # Admins of a class group Chirp is in are recognised too, but only for that class.
            if not is_admin:
                class_scope = await group_directory.admin_groups(self.gateway_client, payload.senderJid, monitored_groups)
                if not class_scope and payload.senderJid.endswith("@lid"):
                    logger.warning(
                        f"Private message from WhatsApp privacy id {payload.senderJid}, which matches no administrator. "
                        "If this is an admin, add this id under Users & Classes."
                    )
            can_command = is_admin or bool(class_scope)
            plain_text = not payload.media and not payload.isForwarded
            if plain_text and funding_service.is_command(text_content):
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                    sender_name=payload.senderName, is_group=False, is_forwarded=False,
                    raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                await session.commit()
                return {"status": await funding_service.handle_command(session, self.gateway_client, payload)}
            if not payload.isForwarded and printing_service.is_command(payload.full_text):
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                    sender_name=payload.senderName, is_group=False, is_forwarded=False,
                    raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                await session.commit()
                saved = None
                if payload.media:
                    try:
                        saved = await self.media_service.process_incoming_media(payload.media)
                    except Exception as exc:
                        logger.error(f"Could not save the file to print: {type(exc).__name__}")
                return {"status": await printing_service.handle(session, self.gateway_client, payload, saved)}
            if plain_text and self.draft_service.is_command(text_content):
                # Recorded first: writing takes a while, and a re-sent webhook must not start it twice.
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                    sender_name=payload.senderName, is_group=False, is_forwarded=False,
                    raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                await session.commit()
                status = await self.draft_service.handle_command(
                    session, self.gateway_client, payload.chatJid, payload.senderJid, text_content,
                    payload.messageId, is_admin=is_admin)
                return {"status": status}
            if can_command and (self.admin_command_service.is_command(text_content) or (plain_text and self._GREETING.match(text_content or ""))):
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
                    reply_text = chat_format.greeting(await bot_number(), is_super_admin=is_admin)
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

            if can_command and plain_text:
                answer = await change_requests.decide(
                    session, self.gateway_client, self.publishing_service, self.deadline_service, text_content,
                    payload.senderJid, is_admin, class_scope)
                if answer is not None:
                    await self.gateway_client.send_text(to=payload.chatJid, text=answer, quoted_message_id=payload.messageId)
                    await assignment_repo.create_source(
                        message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                        sender_name=payload.senderName, is_group=False, is_forwarded=False, raw_text=payload.text,
                        raw_caption=payload.caption, source_timestamp=source_ts)
                    await session.commit()
                    return {"status": "change_decided"}

            # Plain-language answers from an admin: "yes" / "no" on a card, or the deadline Chirp asked for.
            if can_command and plain_text and text_content:
                quick = await self._admin_quick_reply(
                    payload, session, assignment_repo, notification_repo,
                    class_scope=None if is_admin else class_scope, source_ts=source_ts)
                if quick is not None:
                    return quick

            if not payload.media and self.student_command_service.is_student_query(text_content, is_forwarded=payload.isForwarded):
                # Students only ever see work set for a class group they are in.
                in_classes = None if is_admin else await group_directory.member_groups(
                    self.gateway_client, payload.senderJid, monitored_groups)
                student_reply = await self.student_command_service.handle_query(
                    sender_jid=payload.senderJid,
                    text=text_content,
                    assignment_repo=assignment_repo,
                    class_scope=in_classes,
                )
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=student_reply,
                    quoted_message_id=payload.messageId,
                )
                await session.commit()
                return {"status": "student_query_answered"}

        # 3b. A follow-up to what this person just sent ("SEN 301 questions", then "submission today"):
        # add it to that assignment instead of creating another one with another reply.
        if text_content and not payload.media:
            merged = await self._merge_followup(payload, session, assignment_repo, notification_repo, source_ts)
            if merged is not None:
                return merged

        # 3c. "It has been submitted", said in the class group.
        if payload.isGroup and not payload.media and change_requests.says_submitted(text_content):
            codes = find_course_codes(text_content)
            target = await change_requests.find_target(session, payload.chatJid, codes[0] if codes else None)
            if target is not None:
                status = await self._change(payload, session, admin_repo, target, "submitted", None, text_content)
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                    sender_name=payload.senderName, is_group=True, is_forwarded=payload.isForwarded,
                    raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts, assignment_id=target.id)
                await session.commit()
                return {"status": status, "assignment_id": target.id}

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
                    # The photo or file usually holds the actual questions and deadline: read it into the card.
                    await self._read_attachment_into(
                        recent_pending, payload, text_content, media_result, extracted_doc_text,
                        notification_repo, session, admin_repo)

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

        # 4c. A question about assignments is answered (above) or ignored, never saved as an assignment.
        if text_content and not payload.media and not payload.isForwarded and (
                looks_like_question(text_content) or is_request_for_assignment(text_content)):
            await self._say_not_an_assignment(payload, can_command)
            await session.commit()
            return {"status": "ignored", "reason": "ordinary_conversation"}

        # 5. Detect Assignment Intent
        usage = None
        try:
            if can_command and payload.media and not text_content and not extracted_doc_text:
                # A wordless file an admin sends privately is tracked whatever a classifier says (see below), and
                # there is nothing for it to read: go straight to reading the file.
                classification = AssignmentClassification(
                    is_assignment_candidate=True, classification_type="new_assignment", confidence=0.6,
                    reasoning="Sent privately by an admin with a file")
            elif not payload.media and not payload.isForwarded and not worth_classifying(text_content):
                # Chatter with no assignment cue: don't spend an AI call (tokens and seconds) to learn that.
                classification = AssignmentClassification(
                    is_assignment_candidate=False, classification_type="ordinary_conversation", confidence=0.9,
                    reasoning="No assignment cues; AI classification skipped")
            else:
                with ai_usage_scope(session, message_id=payload.messageId) as usage:
                    classification = await self._within_budget(
                        self.detection_service.detect_assignment_intent(
                            text=(text_content or (extracted_doc_text or "")[:2000]),
                            has_media=bool(payload.media),
                        ), "assignment_classification", session)
        except Exception as e:
            logger.error(f"Classification failed for message {payload.messageId}: {type(e).__name__}: {e}")
            await self._alert_ai_problems(usage, admin_repo)
            # AI is completely down (every provider rate-limited or unreachable). Never leave the sender in
            # silence: tell them to try again shortly, and only treat it as an assignment candidate if there
            # is a real signal (media or strong keywords).
            lower_text = text_content.lower() if text_content else ""
            keywords = ["assignment", "homework", "due date", "submission", "deadline", "submit", "project"]
            is_candidate = bool(payload.media) or any(k in lower_text for k in keywords)
            classification = AssignmentClassification(
                is_assignment_candidate=is_candidate,
                classification_type="new_assignment" if is_candidate else "ordinary_conversation",
                confidence=0.0,
                reasoning=f"AI classification failed; heuristic fallback applied: {str(e)}",
            )
            if not payload.isGroup and not is_candidate:
                # AI is down and this looks like ordinary chat: say so instead of silence.
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text="🤖 I'm having trouble understanding messages right now. Please try again in a moment.",
                    quoted_message_id=payload.messageId,
                )
                await session.commit()
                return {"status": "ignored", "reason": "ai_down_unavailable"}

        logger.info(
            f"Classification for message {payload.messageId}: type={classification.classification_type}, "
            f"confidence={classification.confidence}, candidate={classification.is_assignment_candidate}"
        )

        # Low-confidence "new_assignment" calls without a real signal (course code, media, deadline) are
        # probably chatter, not assignments. The AI sometimes over-matches banter like "Omooor ogaa oo".
        # Don't turn those into assignment cards.
        _MIN_ASSIGNMENT_CONFIDENCE = 0.7
        if (classification.is_assignment_candidate
                and classification.classification_type == "new_assignment"
                and classification.confidence < _MIN_ASSIGNMENT_CONFIDENCE
                and not payload.media
                and not payload.isForwarded
                and not find_course_codes(text_content)
                and not self.deadline_service.parse_deadline(text_content or "")[0]):
            classification = AssignmentClassification(
                is_assignment_candidate=False,
                classification_type="ordinary_conversation",
                confidence=classification.confidence,
                reasoning=f"Low-confidence assignment call ({classification.confidence}) with no course, media or deadline signal",
            )

        # An admin who DMs Chirp a course code (or a file) is handing it something to track: don't second-guess them.
        if (not classification.is_assignment_candidate and can_command
                and (find_course_codes(text_content) or payload.media)):
            classification = AssignmentClassification(
                is_assignment_candidate=True, classification_type="new_assignment", confidence=0.6,
                reasoning="Sent privately by an admin with a course code or file")

        if not classification.is_assignment_candidate:
            # Ordinary conversation -> don't create an assignment. In a private chat, always reply so the
            # sender isn't left wondering whether Chirp saw their message. Admins get the detailed hint;
            # everyone else gets a short greeting with /help.
            if not payload.isGroup:
                if can_command:
                    await self._say_not_an_assignment(payload, True)
                else:
                    await self.gateway_client.send_text(
                        to=payload.chatJid,
                        text=chat_format.greeting(await bot_number(), is_super_admin=False),
                        quoted_message_id=payload.messageId,
                    )
                await session.commit()
            return {"status": "ignored", "reason": "ordinary_conversation"}

        # A text with no course, no deadline and no body is a remark about assignments, whatever the AI called it.
        if (not payload.media and not payload.isForwarded
                and classification.classification_type in ("new_assignment", "clarification")
                and not classification.related_course_code
                and not has_assignment_substance(text_content, self.deadline_service)):
            await self._say_not_an_assignment(payload, can_command)
            await session.commit()
            return {"status": "ignored", "reason": "no_assignment_substance"}

        # 6. Check if it's an update / cancellation to an existing assignment
        if classification.classification_type in ["deadline_update", "cancellation", "clarification"]:
            code = classification.related_course_code
            matched_assignment = None
            if payload.isGroup:
                matched_assignment = await change_requests.find_target(session, payload.chatJid, code)
                if matched_assignment is None and code:  # a card of this class still waiting for review
                    matched_assignment = next(iter(await assignment_repo.list_active_for_course(code, {payload.chatJid})), None)
            elif code:
                # In a private chat the class is not said, so it must be one of the sender's own, and only one.
                in_classes = None if is_admin else await group_directory.member_groups(
                    self.gateway_client, payload.senderJid, monitored_groups)
                matches = await assignment_repo.list_active_for_course(code, in_classes)
                if len({a.target_group_jid or settings.CLASS_GROUP_JID for a in matches}) > 1:
                    await assignment_repo.create_source(
                        message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                        sender_name=payload.senderName, is_group=False, is_forwarded=payload.isForwarded,
                        raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts)
                    await session.commit()
                    await self.gateway_client.send_text(
                        to=payload.chatJid, text=chat_format.which_class(matches, can_edit=can_command),
                        quoted_message_id=payload.messageId)
                    return {"status": "ignored", "reason": "course_in_several_classes"}
                matched_assignment = matches[0] if matches else None

            if matched_assignment:
                new_dt, clarif = None, False
                if classification.classification_type == "deadline_update":
                    new_dt, clarif = self.deadline_service.parse_deadline(text_content)
                await assignment_repo.create_source(
                    message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                    sender_name=payload.senderName, is_group=payload.isGroup, is_forwarded=payload.isForwarded,
                    raw_text=payload.text, raw_caption=payload.caption, source_timestamp=source_ts,
                    assignment_id=matched_assignment.id)
                status = "updated_existing_assignment"
                if classification.classification_type != "clarification" and (
                        new_dt or classification.classification_type == "cancellation"):
                    status = await self._change(
                        payload, session, admin_repo, matched_assignment,
                        classification.classification_type, new_dt if not clarif else None, text_content)
                await session.commit()
                return {"status": status, "assignment_id": matched_assignment.id}

        # 6b. One message, several courses ("ICT 305: ... - For CSC 311: ..."): one assignment per course.
        # A file's own text (PDF text, OCR) counts too; the file is attached to every assignment made from it.
        split_text = "\n".join(t for t in (text_content, extracted_doc_text) if t)
        if classification.classification_type == "new_assignment" and split_text:
            split = split_message(split_text)
            if split.segments:
                return await self._create_split(
                    payload, session, split, source_ts=source_ts, can_command=can_command,
                    assignment_repo=assignment_repo, admin_repo=admin_repo, notification_repo=notification_repo,
                    saved_file_url=saved_file_url, saved_storage_path=saved_storage_path)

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

        result = await self._new_assignment_from(
            payload, session, text_content=text_content, source_ts=source_ts, media_b64=media_b64, mime=mime,
            extracted_doc_text=extracted_doc_text, saved_file_url=saved_file_url, saved_storage_path=saved_storage_path,
            can_command=can_command, assignment_repo=assignment_repo, admin_repo=admin_repo,
            notification_repo=notification_repo, allow_resplit=bool(payload.media))
        if "_resplit" in result:
            # A photo whose AI reading lists several courses' work: one assignment per course, photo on each.
            return await self._create_split(
                payload, session, result["_resplit"], source_ts=source_ts, can_command=can_command,
                assignment_repo=assignment_repo, admin_repo=admin_repo, notification_repo=notification_repo,
                saved_file_url=saved_file_url, saved_storage_path=saved_storage_path)
        return result

    async def _create_split(
        self, payload, session, split, *, source_ts, can_command, assignment_repo, admin_repo, notification_repo,
        saved_file_url=None, saved_storage_path=None,
    ) -> dict:
        """Save one assignment per course piece. The message-wide deadline fills in for pieces that state none."""
        # A deadline said once for the whole message ("Both due tomorrow") fills in for every piece that states none.
        # Without such a sentence nothing is borrowed, so one course's date never lands on another.
        segments = split.segments
        shared_deadline = self.deadline_service.parse_deadline(split.shared)[0] if split.shared else None
        made = []
        for n, seg in enumerate(segments, 1):
            res = await self._new_assignment_from(
                payload, session, text_content=seg.text, source_ts=source_ts, media_b64=None, mime=None,
                extracted_doc_text=None, saved_file_url=saved_file_url,
                saved_storage_path=saved_storage_path, can_command=can_command,
                assignment_repo=assignment_repo, admin_repo=admin_repo, notification_repo=notification_repo,
                forced_course=seg.code, source_text=None if n == 1 else seg.text, fallback_deadline=shared_deadline)
            if res.get("_reply_pending"):
                made.append(res)
        logger.info(f"Message {payload.messageId} covered {len(segments)} courses; saved {len(made)} assignments")
        if len(made) <= 1:
            return made[0] if made else {"status": "ignored", "reason": "split_pieces_unusable"}
        return {**made[0], "_split": [m["assignment_id"] for m in made], "status": "queued_for_review_split"}

    async def _new_assignment_from(
        self, payload, session, *, text_content, source_ts, media_b64, mime, extracted_doc_text, saved_file_url,
        saved_storage_path, can_command, assignment_repo, admin_repo, notification_repo,
        forced_course: Optional[str] = None,
        source_text: Optional[str] = None, fallback_deadline: Optional[datetime] = None, allow_resplit: bool = False,
    ) -> dict:
        """Read one assignment out of `text_content` (and any file) and save it for review.

        When a message is split by course, `forced_course` fixes the course, `source_text` is that piece's own text, and `fallback_deadline` is the message-wide deadline for a piece that states none.
        """
        usage = None
        try:
            with ai_usage_scope(session, message_id=payload.messageId) as usage:
                extracted_info, deadline_utc, needs_clarif = await self._within_budget(
                    self.extraction_service.extract(
                        text=text_content,
                        media_base64=media_b64,
                        mime_type=mime,
                        extracted_doc_text=extracted_doc_text,
                    ), "assignment_extraction", session)
        except Exception as e:
            logger.error(f"AI extraction failed for message {payload.messageId}: {type(e).__name__}: {e}. Falling back to reading the text directly.")
            await self._alert_ai_problems(usage, admin_repo)
            source_text = text_content or (extracted_doc_text or "")[:2000]
            extracted_info = heuristic_extract(source_text, self.deadline_service)
            deadline_utc, _ = self.deadline_service.parse_deadline(extracted_info.deadline_iso)
            needs_clarif = deadline_utc is None
            if (extracted_info.course_code == UNKNOWN_COURSE and deadline_utc is None and not payload.media
                    and not payload.isForwarded):
                # Nothing identifies this as an assignment and the AI cannot vouch for it: do not invent a card.
                await self._say_not_an_assignment(payload, can_command)
                await session.commit()
                return {"status": "ignored", "reason": "ai_unavailable_and_no_assignment_signals"}

        if forced_course:
            extracted_info.course_code = forced_course  # the piece's own course, whatever the AI called it
        if allow_resplit and not forced_course:
            again = split_message(extracted_info.description or "")
            if again.segments:
                return {"_resplit": again}

        if deadline_utc is None and fallback_deadline is not None:
            deadline_utc, needs_clarif = fallback_deadline, False

        # Duplicate prevention: if this sender just created a pending assignment with the same text,
        # don't duplicate it (WhatsApp redelivers, and admins sometimes re-send the same message).
        duplicate = await assignment_repo.find_recent_pending_from_sender(
            sender_jid=payload.senderJid,
            chat_jid=payload.chatJid,
            window_seconds=60,
        )
        if duplicate is not None:
            existing_text = (duplicate.description or "")
            same_text = existing_text.strip() == (text_content or "").strip()
            same_course = duplicate.course_code == extracted_info.course_code
            if same_text or (same_course and duplicate.course_code not in (None, "", UNKNOWN_COURSE)):
                # Merge this message into the existing pending assignment instead of duplicating.
                if text_content and text_content not in existing_text:
                    duplicate.description = f"{existing_text}\n\n[Added]: {text_content}".strip()
                await assignment_repo.log_audit(
                    assignment_id=duplicate.id,
                    action="duplicate_merged",
                    actor_jid=payload.senderJid,
                    new_state={"source_message_id": payload.messageId},
                )
                await session.commit()
                return {
                    "status": "duplicate_merged",
                    "assignment_id": duplicate.id,
                    "short_code": duplicate.short_code,
                }

        # Post-extraction validation: even when the AI answers, a result with no course, no deadline,
        # no questions and no media is not an assignment — it's banter the AI over-matched.
        # Don't turn "Assignment Submission" or "Thank you" into a card.
        if (not payload.media and not payload.isForwarded
                and extracted_info.course_code == UNKNOWN_COURSE
                and deadline_utc is None
                and not extracted_info.questions
                and not extracted_info.description.strip()):
            await self._say_not_an_assignment(payload, can_command)
            await session.commit()
            return {"status": "ignored", "reason": "extraction_empty_assignment"}

        # Which course? Weigh every clue (text, AI, the group, what this sender posted lately) by how sure it is.
        # Sure enough: use it. Only a maybe: leave the course open and let the admin confirm a suggestion.
        if forced_course:
            decision = CourseDecision("use", forced_course, 1.0, [], ["the message names this course on its own line"])
        else:
            decision = await resolve_course(
                session, text="\n".join(t for t in (text_content, extracted_doc_text) if t),
                ai_course=extracted_info.course_code, ai_confidence=extracted_info.confidence,
                has_file=bool(payload.media), chat_jid=payload.chatJid, is_group=payload.isGroup, sender_jid=payload.senderJid)
        if decision.action == "use":
            extracted_info.course_code = decision.code
        else:
            extracted_info.course_code = UNKNOWN_COURSE
        course_hint = None if decision.action == "use" or decision.code is None else {
            "code": decision.code, "percent": decision.percent, "alternatives": decision.alternatives}

        target_group = payload.chatJid if payload.isGroup else await class_group_for_sender(
            session, self.gateway_client, payload.senderJid, extracted_info.course_code)

        # An admin forwarding the group's own message to Chirp must not make a second card for the same work.
        if can_command and not payload.isGroup and not payload.media:
            saved = await assignment_repo.find_same_message(
                text=text_content if source_text is None else source_text, target_group_jid=target_group,
                deadline_at=deadline_utc)
            if saved is not None:
                await assignment_repo.log_audit(
                    assignment_id=saved.id, action="duplicate_merged", actor_jid=payload.senderJid,
                    new_state={"source_message_id": payload.messageId})
                await session.commit()
                await self.gateway_client.send_text(
                    to=payload.chatJid, text=chat_format.already_saved(saved), quoted_message_id=payload.messageId)
                return {"status": "duplicate_merged", "assignment_id": saved.id, "short_code": saved.short_code}

        assignment = await assignment_repo.create_assignment(
            course_code=extracted_info.course_code,
            course_title=extracted_info.course_title,
            title=extracted_info.assignment_title,
            description=extracted_info.description,
            questions=extracted_info.questions,
            deadline_at=deadline_utc,
            deadline_clarification_needed=needs_clarif,
            submission_instructions=extracted_info.submission_instructions,
            target_group_jid=target_group,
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
            raw_text=payload.text if source_text is None else source_text,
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
            new_state={
                "confidence": extracted_info.confidence,
                "course": {"action": decision.action, "code": decision.code, "score": decision.score, "why": decision.reasons},
            },
        )

        # Prepare the reminder now; it is held (never sent) until the assignment is approved.
        if deadline_utc and not needs_clarif:
            reminder_time = self.deadline_service.calculate_reminder_time(deadline_utc)
            if reminder_time and assignment.target_group_jid:
                await notification_repo.replace_reminder(assignment.id, assignment.target_group_jid, reminder_time)

        await session.commit()
        # The reply is sent by handle_incoming_message once the sender's burst of messages has settled.
        return {
            "_reply_pending": True,
            "status": "queued_for_review",
            "assignment_id": assignment.id,
            "short_code": assignment.short_code,
            "course": assignment.course_code,
            "course_hint": course_hint,
        }

    # ------------------------------------------------------------------------------------------------------

    async def _read_attachment_into(self, assignment, payload, text_content, media_result, extracted_doc_text,
                                    notification_repo, session, admin_repo) -> None:
        """Run the extraction on a photo or file that joined a pending assignment, and fold in what it finds.

        Before this, grouped attachments were stored but never read, so the card showed a title and no questions.
        Anything the AI cannot read is left alone: the file is still attached for the admin to open.
        """
        media_b64 = payload.media.dataBase64 if payload.media else None
        mime = payload.media.mimeType if payload.media else None
        if media_result and media_result.is_scanned and media_result.rendered_images:
            media_b64, mime = media_result.rendered_images[0], "image/jpeg"
        if media_result and not media_result.vision_needed and extracted_doc_text:
            media_b64, mime = None, None
        usage = None
        try:
            with ai_usage_scope(session, message_id=payload.messageId) as usage:
                info, deadline_utc, _ = await self._within_budget(
                    self.extraction_service.extract(
                        text=text_content, media_base64=media_b64, mime_type=mime, extracted_doc_text=extracted_doc_text),
                    "assignment_extraction", session)
        except Exception as e:
            logger.warning(f"Could not read attachment of {payload.messageId} into {assignment.short_code}: {type(e).__name__}: {e}")
            await self._alert_ai_problems(usage, admin_repo)
            return

        known = {q.strip().lower() for q in (assignment.questions or [])}
        fresh = [q.strip() for q in (info.questions or []) if q and q.strip().lower() not in known]
        if fresh:
            assignment.questions = [*(assignment.questions or []), *fresh]
        if info.course_code and info.course_code != UNKNOWN_COURSE and assignment.course_code in (None, "", UNKNOWN_COURSE):
            assignment.course_code = info.course_code
        if info.course_title and not assignment.course_title:
            assignment.course_title = info.course_title
        if info.assignment_title and info.assignment_title != "Assignment" and assignment.title in (None, "", "Assignment"):
            assignment.title = info.assignment_title
        if info.submission_instructions and not assignment.submission_instructions:
            assignment.submission_instructions = info.submission_instructions
        if info.description and info.description.strip() and not fresh:
            assignment.description = f"{assignment.description}\n\n[From attachment]:\n{info.description.strip()}"
        if assignment.deadline_at is None and deadline_utc is not None:
            assignment.deadline_at = deadline_utc
            assignment.deadline_clarification_needed = False
            reminder_time = self.deadline_service.calculate_reminder_time(deadline_utc)
            if reminder_time and assignment.target_group_jid:
                await notification_repo.replace_reminder(assignment.id, assignment.target_group_jid, reminder_time)
        await session.flush()

    async def _say_not_an_assignment(self, payload: IncomingWhatsAppWebhook, can_command: bool) -> None:
        """Tell an admin in private that a message was not an assignment, at most once every few minutes.

        Several chatty messages in a row used to get the same reply each time, which read as the bot being stuck.
        """
        if not can_command or payload.media:
            return
        now = datetime.now(timezone.utc).timestamp()
        if now - self._chatter_replied.get(payload.senderJid, 0) < 300:
            return
        if len(self._chatter_replied) > 500:
            self._chatter_replied.clear()
        self._chatter_replied[payload.senderJid] = now
        await self.gateway_client.send_text(
            to=payload.chatJid, text=chat_format.not_an_assignment(), quoted_message_id=payload.messageId)

    async def _within_budget(self, call, feature: str, session=None):
        """Wait for an AI call at most the dashboard's AI time budget, however many providers it tries."""
        budget = await runtime_settings.get(session, "AI_CALL_BUDGET_SECONDS")
        try:
            return await asyncio.wait_for(call, timeout=budget)
        except asyncio.TimeoutError:
            await record_ai_provider_call(
                provider="chain", model="-", feature=feature, success=False, latency_ms=round(budget * 1000),
                error_info=ai_errors.ErrorInfo(ai_errors.BUDGET_TIMEOUT, message=f"The AI did not answer within {budget:g}s"))
            raise AIExtractionException("The AI did not answer in time")

    async def _alert_ai_problems(self, usage, admin_repo: AdminRepository) -> None:
        """Tell admins about AI failures that need a person (quota, key, retired model). Never raises."""
        try:
            if usage is not None and usage.problems:
                await ai_alerts.alert_admins(
                    self.gateway_client, admin_repo, usage.problems,
                    cooldown_hours=await runtime_settings.get(admin_repo.session, "AI_ALERT_COOLDOWN_HOURS"))
        except Exception as exc:
            logger.warning("AI alert failed (%s)", type(exc).__name__)

    def _card_already_sent(self, assignment) -> bool:
        created = assignment.created_at
        if created is None:
            return True
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc) - created).total_seconds() > settings.REPLY_DEBOUNCE_SECONDS + 2

    async def _is_assignment_admin(self, payload: IncomingWhatsAppWebhook, admin_repo: AdminRepository, group_jid: Optional[str]) -> bool:
        if await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list):
            return True
        if not group_jid:
            return False
        return group_jid in await group_directory.admin_groups(self.gateway_client, payload.senderJid, {group_jid})

    async def _reply_for_new_assignment(self, payload: IncomingWhatsAppWebhook, session: AsyncSession, result: dict) -> dict:
        """Exactly one reply per submission: publish it, ask for the missing deadline, or hand the admins a card."""
        assignment_repo = AssignmentRepository(session)
        admin_repo = AdminRepository(session)
        notification_repo = NotificationRepository(session)
        if result.get("_split"):
            return await self._reply_for_split(payload, session, result, assignment_repo, admin_repo, notification_repo)
        assignment = await assignment_repo.get_by_id(result["assignment_id"])
        if assignment is None or assignment.status != AssignmentStatus.PENDING_REVIEW:
            return result
        needs_deadline = assignment.deadline_at is None or assignment.deadline_clarification_needed
        number = await bot_number()

        if not payload.isGroup:
            if chat_format.needs_course(assignment) and await self._is_assignment_admin(
                    payload, admin_repo, assignment.target_group_jid):
                # Better one question now than an announcement under the wrong (or no) course.
                await self.gateway_client.send_text(
                    to=payload.chatJid,
                    text=chat_format.ask_course(assignment, result.get("course_hint"), await known_courses(session), needs_deadline=needs_deadline),
                    quoted_message_id=payload.messageId)
                return {**result, "status": "awaiting_course"}
            known_groups = {g.get("jid") for g in (await group_directory.groups(self.gateway_client) or [])}
            group_known = assignment.target_group_jid in known_groups
            if group_known and await self._is_assignment_admin(payload, admin_repo, assignment.target_group_jid):
                # An admin who hands Chirp an assignment in private has already reviewed it.
                if needs_deadline:
                    await self.gateway_client.send_text(
                        to=payload.chatJid, text=chat_format.ask_deadline(assignment), quoted_message_id=payload.messageId)
                    return {**result, "status": "awaiting_deadline"}
                ok, note = await self.review_service.approve_assignment(
                    identifier=assignment.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, notification_repo=notification_repo)
                await session.commit()
                await self.gateway_client.send_text(to=payload.chatJid, text=note, quoted_message_id=payload.messageId)
                return {**result, "status": "published_for_admin" if ok else "queued_for_review"}

            if await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list):
                # An admin whose class group can't be determined: show the card with interactive buttons,
                # so they can tap Approve / Reject / Edit instead of typing commands.
                buttons = chat_format.review_card_buttons(assignment)
                card_text = chat_format.review_card(assignment, self.deadline_service, number, course_hint=result.get("course_hint"))
                res = await self.gateway_client.send_buttons(
                    to=payload.chatJid,
                    text=card_text,
                    buttons=buttons,
                    quoted_message_id=payload.messageId,
                )
                if not res.get("success"):
                    # Fall back to wa.me links if buttons aren't supported.
                    await self.gateway_client.send_text(
                        to=payload.chatJid,
                        text=card_text,
                        quoted_message_id=payload.messageId,
                    )
                return result

        sender_label = payload.senderName or payload.senderJid.partition("@")[0]
        await self.review_service.notify_admins_for_review(
            assignment=assignment, admin_repo=admin_repo, submitter=sender_label, exclude_jids=[payload.senderJid],
            course_hint=result.get("course_hint"))

        # A student forwarding privately gets a single receipt.
        if not payload.isGroup and not await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list):
            try:
                await self.gateway_client.send_text(
                    to=payload.chatJid, text=chat_format.student_receipt(assignment), quoted_message_id=payload.messageId)
            except Exception as e:
                logger.warning(f"Failed to send acknowledgement to private sender {payload.senderJid}: {str(e)}")
        return result

    async def _reply_for_split(self, payload, session, result, assignment_repo, admin_repo, notification_repo) -> dict:
        """One reply for a message that held several assignments; admins still get one card per assignment."""
        pieces = [a for a in [await assignment_repo.get_by_id(i) for i in result["_split"]]
                  if a is not None and a.status == AssignmentStatus.PENDING_REVIEW]
        result = {k: v for k, v in result.items() if k != "_split"}
        if not pieces:
            return result
        if not payload.isGroup:
            known_groups = {g.get("jid") for g in (await group_directory.groups(self.gateway_client) or [])}
            rows, handled = [], 0
            for a in pieces:
                mine = a.target_group_jid in known_groups and await self._is_assignment_admin(payload, admin_repo, a.target_group_jid)
                if not mine:
                    break
                handled += 1
                if a.deadline_at is None or a.deadline_clarification_needed:
                    rows.append((a, "needs_deadline"))
                    continue
                ok, _ = await self.review_service.approve_assignment(
                    identifier=a.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, notification_repo=notification_repo)
                rows.append((a, "published" if ok else "waiting"))
            if handled == len(pieces):  # an admin's own private submission is already reviewed
                await session.commit()
                await self.gateway_client.send_text(
                    to=payload.chatJid, text=chat_format.split_summary(rows, self.deadline_service), quoted_message_id=payload.messageId)
                return {**result, "status": "split_for_admin", "assignments": [a.id for a, _ in rows]}
        sender_label = payload.senderName or payload.senderJid.partition("@")[0]
        for a in pieces:
            await self.review_service.notify_admins_for_review(
                assignment=a, admin_repo=admin_repo, submitter=sender_label, exclude_jids=[payload.senderJid])
        if not payload.isGroup and not await admin_repo.is_admin(payload.senderJid, settings.admin_jid_list):
            await self.gateway_client.send_text(
                to=payload.chatJid, text=chat_format.split_receipt(len(pieces)), quoted_message_id=payload.messageId)
        return {**result, "status": "split_queued_for_review", "assignments": [a.id for a in pieces]}

    async def _change(self, payload, session, admin_repo, assignment, kind, new_deadline, text) -> str:
        """Apply what an admin says; ask the admins about what anyone else says."""
        if kind == "deadline_update" and new_deadline is None:
            return "updated_existing_assignment"  # no clear date to confirm
        # Running one class gives no say over another.
        trusted = await self._is_assignment_admin(payload, admin_repo, assignment.target_group_jid or settings.CLASS_GROUP_JID)
        if not trusted and payload.isGroup:
            trusted = await group_directory.is_group_admin(self.gateway_client, payload.chatJid, payload.senderJid) is True
        if trusted or assignment.status == AssignmentStatus.PENDING_REVIEW:  # unpublished cards are reviewed anyway
            await change_requests.apply(session, self.gateway_client, self.publishing_service, self.deadline_service,
                                        assignment, kind, new_deadline, payload.senderJid)
            return "updated_existing_assignment"
        await change_requests.ask_admins(session, self.gateway_client, admin_repo, self.deadline_service, assignment,
                                         kind, new_deadline, text, payload.senderJid)
        return "change_awaiting_admin"

    async def _merge_followup(
        self, payload, session, assignment_repo: AssignmentRepository, notification_repo: NotificationRepository, source_ts,
    ) -> Optional[dict]:
        """Fold a follow-up message from the same sender into the assignment they just sent. None = not a follow-up."""
        pending = await assignment_repo.find_recent_pending_from_sender(
            sender_jid=payload.senderJid, chat_jid=payload.chatJid, window_seconds=await runtime_settings.get(session, "FOLLOWUP_MERGE_SECONDS"))
        text = (payload.full_text or "").strip()
        if pending is None or not text or len(text) > 600 or payload.isForwarded or looks_like_question(text):
            return None
        codes = find_course_codes(text)
        known = normalise_course(pending.course_code)
        if codes and known != UNKNOWN_COURSE and any(c != known for c in codes):
            return None  # a different course: a different assignment
        deadline_utc, _ = self.deadline_service.parse_deadline(text)
        if not (codes or deadline_utc or self._ASSIGNMENT_WORDS.search(text)):
            return None  # ordinary chat, not part of the assignment

        card_sent = self._card_already_sent(pending)
        if text not in (pending.description or ""):
            pending.description = f"{pending.description}\n\n{text}".strip()
        if codes and known == UNKNOWN_COURSE:
            pending.course_code = f"{re.match(r'[A-Za-z]+', codes[0]).group(0)} {codes[0][len(re.match(r'[A-Za-z]+', codes[0]).group(0)):]}"
        deadline_changed = False
        if deadline_utc:
            pending.deadline_at = deadline_utc
            pending.deadline_clarification_needed = False
            deadline_changed = True
            reminder_time = self.deadline_service.calculate_reminder_time(deadline_utc)
            if reminder_time and pending.target_group_jid:
                await notification_repo.replace_reminder(pending.id, pending.target_group_jid, reminder_time)

        await assignment_repo.create_source(
            message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid, sender_name=payload.senderName,
            is_group=payload.isGroup, is_forwarded=False, raw_text=payload.text, raw_caption=payload.caption,
            source_timestamp=source_ts, assignment_id=pending.id)
        await assignment_repo.log_audit(
            assignment_id=pending.id, action="followup_merged", actor_jid=payload.senderJid,
            new_state={"source_message_id": payload.messageId, "deadline_set": deadline_changed})
        await session.commit()

        if card_sent:
            # The card already went out, so say what changed, briefly, to whoever needs to know.
            if deadline_changed:
                notice = chat_format.deadline_set(pending, self.deadline_service, "Reply *yes* to publish it, or *no* to reject.")
            else:
                notice = chat_format.follow_up_added(pending)
            if not payload.isGroup:
                await self.gateway_client.send_text(to=payload.chatJid, text=notice, quoted_message_id=payload.messageId)
            else:
                admin_repo = AdminRepository(session)
                for jid in await admin_repo.get_all_active_admin_jids(settings.admin_jid_list):
                    try:
                        await self.gateway_client.send_text(to=jid, text=notice)
                    except Exception as e:
                        logger.warning(f"Could not tell admin {jid} about the follow-up: {e}")
        return {"status": "merged_followup", "assignment_id": pending.id, "short_code": pending.short_code}

    _COURSE_ONLY = re.compile(r"^(?:it'?s\s+|for\s+|course\s+)?`?([A-Za-z]{2,4}\s?-?\d{3,4})`?[.!]?$", re.I)

    async def _apply_course(self, target, code: str, payload, session, assignment_repo, notification_repo, reply) -> dict:
        """Set a course the admin confirmed, route the card to that class, and carry on to the next missing step."""
        was = target.course_code
        target.course_code = display_code(code)
        # Work found in a class group stays with that class, whatever the course turns out to be.
        if not (target.target_group_jid and any(src.is_group for src in (target.sources or []))):
            group = await class_group_for_sender(session, self.gateway_client, payload.senderJid, target.course_code)
            if group:
                target.target_group_jid = group
        await assignment_repo.log_audit(
            assignment_id=target.id, action="course_set", actor_jid=payload.senderJid,
            previous_state={"course": was}, new_state={"course": target.course_code})
        needs_deadline = target.deadline_at is None or target.deadline_clarification_needed
        if not needs_deadline and target.target_group_jid:
            reminder_time = self.deadline_service.calculate_reminder_time(target.deadline_at)
            if reminder_time:
                await notification_repo.replace_reminder(target.id, target.target_group_jid, reminder_time)
        await session.flush()
        if needs_deadline:
            return await reply(chat_format.ask_deadline(target), "awaiting_deadline", assignment_id=target.id)
        own = any(src.sender_jid == payload.senderJid and not src.is_group for src in (target.sources or []))
        if own and target.target_group_jid:
            ok, note = await self.review_service.approve_assignment(
                identifier=target.short_code, admin_jid=payload.senderJid,
                assignment_repo=assignment_repo, notification_repo=notification_repo)
            return await reply(note, "published_for_admin" if ok else "queued_for_review", assignment_id=target.id)
        return await reply(chat_format.edited(target, f"Course is now {target.course_code}.", self.deadline_service),
                           "edited", assignment_id=target.id)

    _RENAME = re.compile(
        r"^(?:no[,.\s]+)?(?:please\s+|pls\s+)?(?:rename|retitle|re-title|call|title|name)\s+(?:it\s+|this\s+)?(?:to\s+|as\s+)?(.+)$",
        re.I | re.S)
    _COURSE = re.compile(
        r"^(?:no[,.\s]+)?(?:please\s+)?(?:(?:change|set|make)\s+)?(?:the\s+)?course\s+(?:code\s+)?(?:is\s+|to\s+|as\s+)?"
        r"([A-Za-z]{2,4}\s?-?\d{3,4})\s*$", re.I)

    async def _admin_edit(self, text, quoted_ref, assignment_repo, notification_repo, in_scope, reply, payload) -> Optional[dict]:
        """"Rename it to ...", "course CSC 301": change the card the admin means. None = not an edit."""
        rename = self._RENAME.match(text)
        course = self._COURSE.match(text)
        if not (rename or course):
            return None
        target = await assignment_repo.get_by_short_code(quoted_ref) if quoted_ref else None
        if target is not None and not in_scope(target):
            target = None
        if target is None:
            pending = [a for a in await assignment_repo.list_pending_reviews() if in_scope(a)]
            if not pending:
                return None
            now = datetime.now(timezone.utc)

            def age(a):
                created = a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc)
                return (now - created).total_seconds()
            # The only card waiting, or the latest one if it is fresh; otherwise guessing could edit the wrong one.
            if len(pending) == 1 or age(pending[0]) <= 30 * 60:
                target = pending[0]
            else:
                return await reply(chat_format.pick_one(pending), "ambiguous_edit")
        changes = []
        if course:
            return await self._apply_course(
                target, course.group(1), payload, assignment_repo.session, assignment_repo, notification_repo, reply)
        else:
            title = rename.group(1).strip()
            # "SEN301 practical workbook submission, tomorrow": a trailing time phrase sets the deadline, not the name.
            head, sep, tail = title.rpartition(",")
            if sep and head.strip() and len(tail.strip()) <= 30:
                deadline_utc, _ = self.deadline_service.parse_deadline(tail.strip())
                if deadline_utc is not None:
                    title = head.strip()
                    target.deadline_at = deadline_utc
                    target.deadline_clarification_needed = False
                    changes.append("Deadline updated.")
                    reminder_time = self.deadline_service.calculate_reminder_time(deadline_utc)
                    if reminder_time and target.target_group_jid:
                        await notification_repo.replace_reminder(target.id, target.target_group_jid, reminder_time)
            title = re.sub(r"\s+", " ", title).strip(" .,:;-")[:120]
            if not title:
                return None
            target.title = title
            changes.insert(0, "Renamed.")
        await assignment_repo.log_audit(
            assignment_id=target.id, action="admin_edit", actor_jid=payload.senderJid, new_state={"title": target.title, "course": target.course_code})
        await assignment_repo.session.flush()
        return await reply(chat_format.edited(target, " ".join(changes), self.deadline_service), "edited", assignment_id=target.id)

    async def _admin_quick_reply(
        self, payload, session, assignment_repo: AssignmentRepository, notification_repo: NotificationRepository,
        class_scope: Optional[set], source_ts,
    ) -> Optional[dict]:
        """"yes" / "no" on a card, or the deadline Chirp asked for. None = this message is something else."""
        text = (payload.full_text or "").strip()
        lowered = text.lower().strip(" .!")
        quoted_ref = chat_format.ref_from_quoted(payload.quotedMessage.text if payload.quotedMessage else None)

        def in_scope(a) -> bool:
            return class_scope is None or a.target_group_jid in class_scope

        async def reply(message: str, status: str, **extra) -> dict:
            await self.gateway_client.send_text(to=payload.chatJid, text=message, quoted_message_id=payload.messageId)
            await assignment_repo.create_source(
                message_id=payload.messageId, chat_jid=payload.chatJid, sender_jid=payload.senderJid,
                sender_name=payload.senderName, is_group=False, is_forwarded=False, raw_text=payload.text,
                raw_caption=payload.caption, source_timestamp=source_ts)
            await session.commit()
            return {"status": status, **extra}

        if lowered in self._APPROVE_ALL:
            waiting = [a for a in await assignment_repo.list_pending_reviews() if in_scope(a)]
            ready = [a for a in waiting if not chat_format.needs_course(a) and a.deadline_at is not None
                     and not a.deadline_clarification_needed]
            codes = [a.short_code for a in ready]
            published = 0
            for code in codes:
                ok, _ = await self.review_service.approve_assignment(
                    identifier=code, admin_jid=payload.senderJid, assignment_repo=assignment_repo, notification_repo=notification_repo)
                published += 1 if ok else 0
            return await reply(chat_format.bulk_approved(published, len(waiting) - len(ready)), "quick_approved_all")

        if lowered in self._REJECT_ALL:
            reply_text = await self.admin_command_service.reject_all_waiting(
                payload.senderJid, assignment_repo, notification_repo, class_scope)
            return await reply(reply_text, "quick_rejected_all")

        typed_ref = None
        with_ref = re.fullmatch(r"(\w+)\s+`?([A-Za-z0-9]{6})`?", lowered)
        if with_ref and (with_ref.group(1) in self._YES or with_ref.group(1) in self._NO):
            lowered, typed_ref = with_ref.group(1), with_ref.group(2).upper()
        if lowered in self._YES or lowered in self._NO:
            quoted_ref = typed_ref or quoted_ref
            target = await assignment_repo.get_by_short_code(quoted_ref) if quoted_ref else None
            if target is not None and not in_scope(target):
                target = None
            if target is None:
                pending = [a for a in await assignment_repo.list_pending_reviews() if in_scope(a)]
                if not pending:
                    return None  # nothing to approve: let the message be handled normally
                if len(pending) > 1:
                    return await reply(chat_format.pick_one(pending), "ambiguous_quick_reply")
                target = pending[0]
            if lowered in self._YES:
                needs_deadline = target.deadline_at is None or target.deadline_clarification_needed
                if needs_deadline:
                    return await reply(chat_format.ask_deadline(target), "awaiting_deadline", assignment_id=target.id)
                ok, note = await self.review_service.approve_assignment(
                    identifier=target.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, notification_repo=notification_repo)
            else:
                ok, note = await self.review_service.reject_assignment(
                    identifier=target.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, reason="Rejected by admin", notification_repo=notification_repo)
            return await reply(note, "quick_approved" if ok and lowered in self._YES else "quick_rejected", assignment_id=target.id)

        # The answer to "which course?": just the code.
        answer = self._COURSE_ONLY.match(text)
        if answer:
            waiting = [a for a in await assignment_repo.list_pending_reviews() if in_scope(a) and chat_format.needs_course(a)]
            target = next((a for a in waiting if a.short_code == quoted_ref), None) if quoted_ref else None
            target = target or (waiting[0] if waiting else None)
            if target is not None:
                return await self._apply_course(
                    target, answer.group(1), payload, session, assignment_repo, notification_repo, reply)

        edit = await self._admin_edit(text, quoted_ref, assignment_repo, notification_repo, in_scope, reply, payload)
        if edit is not None:
            return edit

        # A deadline for something still waiting on one.
        if len(text) <= 60 and not find_course_codes(text):
            deadline_utc, _ = self.deadline_service.parse_deadline(text)
            if deadline_utc is None:
                return None
            awaiting = [a for a in await assignment_repo.list_awaiting_deadline(class_scope)]
            typed = next((a for a in awaiting if a.short_code in text.upper().replace(",", " ").split()), None)
            target = typed or (next((a for a in awaiting if a.short_code == quoted_ref), None) if quoted_ref else None)
            target = target or (awaiting[0] if awaiting else None)
            if target is None:
                return None
            target.deadline_at = deadline_utc
            target.deadline_clarification_needed = False
            reminder_time = self.deadline_service.calculate_reminder_time(deadline_utc)
            if reminder_time and target.target_group_jid:
                await notification_repo.replace_reminder(target.id, target.target_group_jid, reminder_time)
            await assignment_repo.log_audit(
                assignment_id=target.id, action="deadline_set", actor_jid=payload.senderJid, new_state={"deadline": str(deadline_utc)})
            await session.flush()
            # Their own private submission is already reviewed: publish. Someone else's still needs a yes.
            own = any(src.sender_jid == payload.senderJid and not src.is_group for src in (target.sources or []))
            if own and target.target_group_jid:
                ok, note = await self.review_service.approve_assignment(
                    identifier=target.short_code, admin_jid=payload.senderJid,
                    assignment_repo=assignment_repo, notification_repo=notification_repo)
                return await reply(note, "published_for_admin" if ok else "queued_for_review", assignment_id=target.id)
            return await reply(
                chat_format.deadline_set(target, self.deadline_service, "Reply *yes* to publish it, or *no* to reject."),
                "deadline_set", assignment_id=target.id)
        return None
