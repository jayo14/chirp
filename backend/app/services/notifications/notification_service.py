import logging
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.notification import ScheduledNotification, NotificationType, NotificationStatus
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services import maintenance

logger = logging.getLogger(__name__)

HOLD_RECHECK = timedelta(minutes=1)
HELD = "held_for_maintenance"


class NotificationService:
    def __init__(
        self,
        gateway_client: Optional[WhatsAppGatewayClient] = None,
        deadline_service: Optional[DeadlineService] = None,
        publishing_service: Optional[PublishingService] = None,
    ):
        self.gateway_client = gateway_client or WhatsAppGatewayClient()
        self.deadline_service = deadline_service or DeadlineService()
        self.publishing_service = publishing_service or PublishingService(
            gateway_client=self.gateway_client,
            deadline_service=self.deadline_service,
        )

    def format_24h_reminder(self, assignment: Assignment) -> str:
        course_line = f"{assignment.course_code}"
        if assignment.course_title:
            course_line += f" – {assignment.course_title}"

        deadline_str = self.deadline_service.format_deadline_for_display(assignment.deadline_at)

        return (
            f"⏰ *ASSIGNMENT REMINDER*\n\n"
            f"*Course:* {course_line}\n\n"
            f"*Assignment:* {assignment.title}\n\n"
            f"*Deadline:* {deadline_str}\n\n"
            f"Don't forget to complete and submit your assignment!"
        )

    def format_weekly_digest(self, upcoming_assignments: List[Assignment]) -> str:
        if not upcoming_assignments:
            return (
                "📚 *WEEKLY ASSIGNMENT UPDATE*\n\n"
                "There are no outstanding assignments scheduled for this week! 🎉\n\n"
                "Enjoy your week and stay prepared!"
            )

        now_utc = datetime.now(timezone.utc)
        items_text = []
        for idx, assign in enumerate(upcoming_assignments):
            c_line = f"*{idx + 1}. {assign.course_code}"
            if assign.course_title:
                c_line += f" – {assign.course_title}*"
            else:
                c_line += "*"

            desc_brief = assign.description.split("\n")[0][:120].strip()
            deadline_str = self.deadline_service.format_deadline_for_display(assign.deadline_at)

            # Remaining time calculation per PRD section 4.9
            remaining_str = ""
            if assign.deadline_at:
                due = assign.deadline_at if assign.deadline_at.tzinfo else assign.deadline_at.replace(tzinfo=timezone.utc)
                diff = due - now_utc
                total_secs = int(diff.total_seconds())
                if total_secs > 86400:
                    days = total_secs // 86400
                    remaining_str = f" (in {days} days)"
                elif total_secs > 0 and self.deadline_service.has_time(assign.deadline_at):
                    hours = total_secs // 3600
                    remaining_str = f" (in {hours} hours)"
                else:
                    remaining_str = " (due today)"

            item = f"{c_line}\n\n{desc_brief}\n\nDeadline: {deadline_str}{remaining_str}."
            items_text.append(item)

        joined_items = "\n\n".join(items_text)

        return (
            f"📚 *WEEKLY ASSIGNMENT UPDATE*\n\n"
            f"Here are the assignments you should keep track of this week.\n\n"
            f"{joined_items}\n\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"*Don't wait until the last minute. Start early!*"
        )

    async def execute_notification(
        self,
        notification: ScheduledNotification,
        notification_repo: NotificationRepository,
        assignment_repo: AssignmentRepository,
    ) -> bool:
        try:
            if await maintenance.is_paused(notification_repo.session, notification.target_jid):
                # Held, not failed: no retry is used up and it goes out once the switch is lifted.
                notification.status = NotificationStatus.PENDING
                notification.scheduled_for = datetime.now(timezone.utc) + HOLD_RECHECK
                notification.payload = {**(notification.payload or {}), HELD: True}
                await notification_repo.session.flush()
                return False

            if notification.notification_type == NotificationType.REMINDER_24H:
                if not notification.assignment_id:
                    await notification_repo.mark_failed(notification.id, "Missing assignment ID for reminder")
                    return False

                assignment = await assignment_repo.get_by_id(notification.assignment_id)
                if not assignment or assignment.status in [AssignmentStatus.CANCELLED, AssignmentStatus.REJECTED]:
                    await notification_repo.cancel_for_assignment(notification.assignment_id)
                    return False

                deadline = assignment.deadline_at
                if deadline and deadline.tzinfo is None:
                    deadline = deadline.replace(tzinfo=timezone.utc)
                if (notification.payload or {}).get(HELD) and deadline and deadline <= datetime.now(timezone.utc):
                    # The pause outlasted the deadline: a reminder now would only confuse the class.
                    notification.status = NotificationStatus.CANCELLED
                    await notification_repo.session.flush()
                    return False

                if assignment.status in [AssignmentStatus.PENDING_REVIEW, AssignmentStatus.DETECTED, AssignmentStatus.APPROVED]:
                    # Prepared, but nobody has approved it yet: never remind the class about an unconfirmed assignment.
                    notification.status = NotificationStatus.PENDING
                    notification.scheduled_for = datetime.now(timezone.utc) + timedelta(minutes=10)
                    await notification_repo.session.flush()
                    return False

                try:
                    first_id = await self.publishing_service.send_reminder(assignment, notification.target_jid)
                except Exception as exc:
                    await notification_repo.mark_failed(notification.id, str(exc))
                    return False
                assignment.last_announced_message_id = first_id or assignment.last_announced_message_id
                assignment.last_announced_at = datetime.now(timezone.utc)
                await notification_repo.mark_sent(notification.id, datetime.now(timezone.utc))
                # A date-only deadline gets a second reminder on the morning it is due.
                deadline = assignment.deadline_at
                if deadline and not self.deadline_service.has_time(deadline):
                    following = self.deadline_service.calculate_reminder_time(deadline)
                    if following:
                        await notification_repo.replace_reminder(assignment.id, notification.target_jid, following)
                return True

            elif notification.notification_type == NotificationType.WEEKLY_DIGEST:
                now_utc = datetime.now(timezone.utc)
                upcoming = await assignment_repo.list_active_upcoming(now_utc, {notification.target_jid})
                text = self.format_weekly_digest(upcoming)

                res = await self.gateway_client.send_text(
                    to=notification.target_jid,
                    text=text,
                )
                if res.get("success"):
                    await notification_repo.mark_sent(notification.id, datetime.now(timezone.utc))
                    return True
                else:
                    await notification_repo.mark_failed(notification.id, res.get("error", "Gateway send failed"))
                    return False

            elif notification.notification_type == NotificationType.ASSIGNMENT_UPDATE:
                payload = notification.payload or {}
                update_text = payload.get("text", "Assignment details updated.")
                res = await self.gateway_client.send_text(
                    to=notification.target_jid,
                    text=update_text,
                )
                if res.get("success"):
                    await notification_repo.mark_sent(notification.id, datetime.now(timezone.utc))
                    return True
                else:
                    await notification_repo.mark_failed(notification.id, res.get("error", "Gateway send failed"))
                    return False

            elif notification.notification_type == NotificationType.ASSIGNMENT_PUBLICATION:
                if not notification.assignment_id:
                    await notification_repo.mark_failed(notification.id, "Missing assignment ID for publication outbox")
                    return False

                assignment = await assignment_repo.get_by_id(notification.assignment_id)
                if not assignment:
                    await notification_repo.mark_failed(notification.id, f"Assignment {notification.assignment_id} not found")
                    return False

                if assignment.status in [AssignmentStatus.CANCELLED, AssignmentStatus.REJECTED]:
                    await notification_repo.cancel_for_assignment(notification.assignment_id)
                    return False

                if assignment.status == AssignmentStatus.PUBLISHED:
                    await notification_repo.mark_sent(notification.id, datetime.now(timezone.utc))
                    return True

                await self.publishing_service.publish_assignment(
                    assignment=assignment,
                    assignment_repo=assignment_repo,
                    notification_repo=notification_repo,
                    target_group_jid=notification.target_jid,
                )
                await notification_repo.mark_sent(notification.id, datetime.now(timezone.utc))
                return True

            return False
        except Exception as e:
            logger.error(f"Error executing notification {notification.id}: {str(e)}")
            await notification_repo.mark_failed(notification.id, str(e))
            return False
