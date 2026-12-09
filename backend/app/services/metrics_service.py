from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.notification import (
    NotificationStatus,
    NotificationType,
    ScheduledNotification,
)
from backend.app.models.source import AssignmentSource


class MetricsService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def _count(self, model, *conditions) -> int:
        value = (await self.session.execute(select(func.count()).select_from(model).where(*conditions))).scalar_one()
        return int(value or 0)

    async def get_metrics_summary(self, days: int = 30) -> dict:
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=days)
        assignment_window = Assignment.created_at >= since
        notification_window = ScheduledNotification.created_at >= since
        source_window = AssignmentSource.created_at >= since

        total_assignments = await self._count(Assignment, assignment_window)
        published_count = await self._count(Assignment, assignment_window, Assignment.status == AssignmentStatus.PUBLISHED)
        pending_count = await self._count(Assignment, assignment_window, Assignment.status == AssignmentStatus.PENDING_REVIEW)
        rejected_count = await self._count(Assignment, assignment_window, Assignment.status == AssignmentStatus.REJECTED)
        total_sources = await self._count(AssignmentSource, source_window)

        reminder_scope = (
            notification_window,
            ScheduledNotification.notification_type == NotificationType.REMINDER_24H,
        )
        reminders_sent = await self._count(ScheduledNotification, *reminder_scope, ScheduledNotification.status == NotificationStatus.SENT)
        reminders_pending = await self._count(ScheduledNotification, *reminder_scope, ScheduledNotification.status == NotificationStatus.PENDING)
        reminders_failed = await self._count(ScheduledNotification, *reminder_scope, ScheduledNotification.status == NotificationStatus.FAILED)
        completed_reminders = reminders_sent + reminders_failed
        delivery_rate = 0.0 if completed_reminders == 0 else round(reminders_sent / completed_reminders * 100, 1)

        duplicate_stmt = (
            select(Assignment.published_message_id)
            .where(Assignment.created_at >= since, Assignment.published_message_id.is_not(None))
            .group_by(Assignment.published_message_id)
            .having(func.count(Assignment.id) > 1)
        )
        duplicate_publications = len((await self.session.execute(duplicate_stmt)).all())
        activity = await self._activity(since, now, days)

        return {
            "range_days": days,
            "assignments": {
                "total_detected": total_assignments,
                "published": published_count,
                "pending_review": pending_count,
                "rejected": rejected_count,
            },
            "delivery_reliability": {
                "reminder_delivery_rate_percent": delivery_rate,
                "reminders_sent": reminders_sent,
                "reminders_pending": reminders_pending,
                "reminders_failed": reminders_failed,
                "duplicate_publications": duplicate_publications,
            },
            "traffic": {"total_source_messages_ingested": total_sources},
            "activity": activity,
        }

    async def _activity(self, since: datetime, now: datetime, days: int) -> list[dict]:
        assignments = (await self.session.execute(
            select(Assignment.created_at).where(Assignment.created_at >= since)
        )).scalars().all()
        notifications = (await self.session.execute(
            select(ScheduledNotification.created_at, ScheduledNotification.status)
            .where(ScheduledNotification.created_at >= since)
        )).all()

        hourly = days == 1
        interval_count = 24 if hourly else min(days, 30)
        if hourly:
            start = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=interval_count - 1)
        else:
            start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=interval_count - 1)
        counts: dict[datetime, dict[str, int]] = {}
        for index in range(interval_count):
            bucket = start + (timedelta(hours=index) if hourly else timedelta(days=index))
            counts[bucket] = {"assignments": 0, "notifications_sent": 0, "notifications_failed": 0}

        def bucket_for(value: datetime) -> datetime:
            if value.tzinfo is None:
                value = value.replace(tzinfo=timezone.utc)
            value = value.astimezone(timezone.utc)
            return value.replace(minute=0, second=0, microsecond=0) if hourly else value.replace(hour=0, minute=0, second=0, microsecond=0)

        for created_at in assignments:
            bucket = bucket_for(created_at)
            if bucket in counts:
                counts[bucket]["assignments"] += 1
        for created_at, status in notifications:
            bucket = bucket_for(created_at)
            if bucket in counts and status == NotificationStatus.SENT:
                counts[bucket]["notifications_sent"] += 1
            elif bucket in counts and status == NotificationStatus.FAILED:
                counts[bucket]["notifications_failed"] += 1

        return [
            {
                "timestamp": bucket.isoformat(),
                **values,
            }
            for bucket, values in counts.items()
        ]
