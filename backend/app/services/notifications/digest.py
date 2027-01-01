"""The weekly digest: one message for each class, listing only that class's work."""
from datetime import datetime
from typing import List

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.notification import NotificationType, ScheduledNotification
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.class_routing import served_groups


async def queue_weekly_digests(session: AsyncSession, when: datetime) -> List[ScheduledNotification]:
    """Queue a digest for every class Chirp serves. What each one lists is worked out when it is sent."""
    repo = NotificationRepository(session)
    return [
        await repo.create_notification(notification_type=NotificationType.WEEKLY_DIGEST, target_jid=group, scheduled_for=when)
        for group in await served_groups(session)
    ]
