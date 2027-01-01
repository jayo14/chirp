import logging
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Sequence, Tuple
from sqlalchemy import update, and_
from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.review import ReviewQueue, ReviewStatus
from backend.app.models.notification import NotificationType
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services.notifications.notification_service import NotificationService
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.app.services import chat_format
from backend.app.services.command_links import bot_number, link
from backend.app.services import maintenance
from backend.app.services.class_routing import class_reviewer
from backend.app.services.group_directory import group_directory

logger = logging.getLogger(__name__)


class ReviewService:
    def __init__(
        self,
        gateway_client: Optional[WhatsAppGatewayClient] = None,
        publishing_service: Optional[PublishingService] = None,
        deadline_service: Optional[DeadlineService] = None,
        notification_service: Optional[NotificationService] = None,
    ):
        self.gateway_client = gateway_client or WhatsAppGatewayClient()
        self.deadline_service = deadline_service or DeadlineService()
        self.publishing_service = publishing_service or PublishingService(
            gateway_client=self.gateway_client,
            deadline_service=self.deadline_service,
        )
        self.notification_service = notification_service or NotificationService(
            gateway_client=self.gateway_client,
            deadline_service=self.deadline_service,
            publishing_service=self.publishing_service,
        )

    def format_admin_review_notification(
        self, assignment: Assignment, number: Optional[str] = None, submitter: Optional[str] = None
    ) -> str:
        return chat_format.review_card(assignment, self.deadline_service, number, submitter=submitter)

    async def notify_admins_for_review(
        self,
        assignment: Assignment,
        admin_repo: AdminRepository,
        submitter: Optional[str] = None,
        exclude_jids: Sequence[str] = (),
        course_hint: Optional[dict] = None,
    ) -> int:
        """One review card per admin. Skips whoever sent the assignment (they get their reply instead) and repeats."""
        admin_jids = list(await admin_repo.get_all_active_admin_jids(settings.admin_jid_list))
        # The course rep who linked the class reviews it too, as long as they still run the group: their "yes" counts.
        rep = await class_reviewer(admin_repo.session, assignment.target_group_jid)
        if rep and await group_directory.is_group_admin(self.gateway_client, assignment.target_group_jid, rep):
            admin_jids.append(admin_repo.to_whatsapp_jid(rep))
        review_text = chat_format.review_card(
            assignment, self.deadline_service, await bot_number(), submitter=submitter, course_hint=course_hint)
        skip = {admin_repo.normalize_jid(j) for j in exclude_jids}
        sent = 0
        for admin_jid in admin_jids:
            key = admin_repo.normalize_jid(admin_jid)
            if key in skip:
                continue
            skip.add(key)
            try:
                await self.gateway_client.send_text(to=admin_jid, text=review_text)
                sent += 1
            except Exception as e:
                logger.error(f"Failed to send review prompt to admin {admin_jid}: {str(e)}")
        return sent

    async def approve_assignment(
        self,
        identifier: str,
        admin_jid: str,
        assignment_repo: AssignmentRepository,
        notification_repo: NotificationRepository,
        notes: Optional[str] = None,
    ) -> Tuple[bool, str]:
        assignment = await assignment_repo.get_by_id_or_short_code(identifier)
        if not assignment:
            return False, f"Assignment with ID/code '{identifier}' not found."

        # 1. Atomic status transition: PENDING_REVIEW -> APPROVED
        # Prevents concurrent double-approvals from creating duplicate publication jobs
        stmt = (
            update(Assignment)
            .where(
                and_(
                    Assignment.id == assignment.id,
                    Assignment.status == AssignmentStatus.PENDING_REVIEW,
                )
            )
            .values(status=AssignmentStatus.APPROVED)
        )
        res = await assignment_repo.session.execute(stmt)
        if res.rowcount == 0:
            cur = await assignment_repo.get_by_id(assignment.id)
            cur_status = cur.status.value if cur else "unknown"
            return False, f"Assignment {assignment.course_code} ({assignment.short_code}) cannot be approved from status '{cur_status}'."

        # 2. Update review record
        for review_rec in assignment.review_records:
            if review_rec.status == ReviewStatus.PENDING:
                review_rec.status = ReviewStatus.APPROVED
                review_rec.reviewed_by_jid = admin_jid
                review_rec.reviewed_at = datetime.now(timezone.utc)
                review_rec.admin_notes = notes

        # 3. Log audit trail
        await assignment_repo.log_audit(
            assignment_id=assignment.id,
            action="approved",
            actor_jid=admin_jid,
            new_state={"notes": notes},
        )

        # 4. Outbox pattern: Persist publication event in the same DB transaction
        now_utc = datetime.now(timezone.utc)
        outbox_event = await notification_repo.create_notification(
            notification_type=NotificationType.ASSIGNMENT_PUBLICATION,
            target_jid=assignment.target_group_jid or settings.CLASS_GROUP_JID,
            scheduled_for=now_utc,
            assignment_id=assignment.id,
            payload={"admin_jid": admin_jid, "notes": notes},
        )
        await assignment_repo.session.flush()

        # 5. Immediate best-effort decoupled dispatch
        try:
            executed = await self.notification_service.execute_notification(
                notification=outbox_event,
                notification_repo=notification_repo,
                assignment_repo=assignment_repo,
            )
            if executed:
                return True, chat_format.published(assignment, self.deadline_service, self._reminder_note(assignment))
            if await maintenance.is_paused(assignment_repo.session, outbox_event.target_jid):
                return True, chat_format.held(assignment)
            return True, chat_format.queued(assignment)
        except Exception as e:
            logger.warning(f"Immediate publication outbox dispatch deferred: {str(e)}")
            return True, chat_format.queued(assignment)

    def _reminder_note(self, assignment: Assignment) -> Optional[str]:
        if not assignment.deadline_at or assignment.deadline_clarification_needed:
            return "⏰ No reminder yet. Reply with a deadline to set one."
        deadline = assignment.deadline_at if assignment.deadline_at.tzinfo else assignment.deadline_at.replace(tzinfo=timezone.utc)
        now = datetime.now(timezone.utc)
        if deadline <= now:
            return "⏰ The deadline has already passed, so no reminder will be sent."
        if not self.deadline_service.has_time(deadline):
            times = [self.deadline_service.format_deadline_friendly(at)
                     for at in self.deadline_service.date_only_reminders(deadline) if at > now]
            if not times:
                return "📣 Due today, so this announcement is the reminder."
            return f"⏰ Reminder{'s' if len(times) > 1 else ''} set for {' and '.join(times)}"
        window = timedelta(hours=settings.DEFAULT_REMINDER_HOURS)
        if deadline - now <= window:
            return "📣 Due within 24h, so this announcement is the reminder."
        return f"⏰ Reminder set for {self.deadline_service.format_deadline_friendly(deadline - window)}"

    async def reject_many(
        self,
        assignments: Sequence[Assignment],
        admin_jid: str,
        assignment_repo: AssignmentRepository,
        notification_repo: NotificationRepository,
        reason: str = "Rejected by admin",
    ) -> int:
        """Reject several waiting cards at once; returns how many really were rejected."""
        done = 0
        for assignment in list(assignments):
            ok, _ = await self.reject_assignment(
                identifier=assignment.short_code, admin_jid=admin_jid, assignment_repo=assignment_repo,
                reason=reason, notification_repo=notification_repo)
            done += 1 if ok else 0
        return done

    async def expire_stale(
        self,
        assignment_repo: AssignmentRepository,
        notification_repo: NotificationRepository,
        max_age_hours: float,
        now: Optional[datetime] = None,
    ) -> List[Assignment]:
        """Reject cards nobody has acted on for `max_age_hours`. 0 or less turns expiry off."""
        if max_age_hours <= 0:
            return []
        cutoff = (now or datetime.now(timezone.utc)) - timedelta(hours=max_age_hours)
        stale = await assignment_repo.list_stale_pending(cutoff)
        expired = []
        for assignment in stale:
            ok, _ = await self.reject_assignment(
                identifier=assignment.short_code, admin_jid="system", assignment_repo=assignment_repo,
                reason=f"Expired: nobody reviewed it within {max_age_hours:g}h", notification_repo=notification_repo)
            if ok:
                await assignment_repo.log_audit(assignment_id=assignment.id, action="expired", actor_jid="system")
                expired.append(assignment)
        return expired

    async def reject_assignment(
        self,
        identifier: str,
        admin_jid: str,
        assignment_repo: AssignmentRepository,
        reason: Optional[str] = None,
        notification_repo: Optional[NotificationRepository] = None,
    ) -> Tuple[bool, str]:
        assignment = await assignment_repo.get_by_id_or_short_code(identifier)
        if not assignment:
            return False, f"Assignment with ID/code '{identifier}' not found."

        # Atomic status transition: PENDING_REVIEW -> REJECTED
        stmt = (
            update(Assignment)
            .where(
                and_(
                    Assignment.id == assignment.id,
                    Assignment.status == AssignmentStatus.PENDING_REVIEW,
                )
            )
            .values(status=AssignmentStatus.REJECTED)
        )
        res = await assignment_repo.session.execute(stmt)
        if res.rowcount == 0:
            cur = await assignment_repo.get_by_id(assignment.id)
            cur_status = cur.status.value if cur else "unknown"
            return False, f"Assignment {assignment.course_code} ({assignment.short_code}) cannot be rejected from status '{cur_status}'."

        for review_rec in assignment.review_records:
            if review_rec.status == ReviewStatus.PENDING:
                review_rec.status = ReviewStatus.REJECTED
                review_rec.reviewed_by_jid = admin_jid
                review_rec.reviewed_at = datetime.now(timezone.utc)
                review_rec.admin_notes = reason

        await assignment_repo.log_audit(
            assignment_id=assignment.id,
            action="rejected",
            actor_jid=admin_jid,
            new_state={"reason": reason},
        )

        # The reminder prepared for this assignment must never go out.
        await (notification_repo or NotificationRepository(assignment_repo.session)).cancel_for_assignment(assignment.id)
        return True, chat_format.rejected(assignment)
