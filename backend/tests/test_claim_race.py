from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.repositories.notification_repo import NotificationRepository


@pytest.mark.asyncio
async def test_notification_already_claimed_by_other_worker_is_not_returned(test_engine):
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    now = datetime.now(timezone.utc)
    async with factory() as seed:
        notif = await NotificationRepository(seed).create_notification(
            NotificationType.WEEKLY_DIGEST, "group@g.us", now - timedelta(minutes=1)
        )
        await seed.commit()
        notif_id = notif.id

    async with factory() as worker_a, factory() as worker_b:
        first = await NotificationRepository(worker_a).claim_due_notifications(now)
        await worker_a.commit()
        second = await NotificationRepository(worker_b).claim_due_notifications(now)
        await worker_b.commit()

    assert [n.id for n in first] == [notif_id]
    assert second == []


@pytest.mark.asyncio
async def test_lost_claim_race_returns_nothing(test_engine, monkeypatch):
    """Another worker flips the row between our SELECT and UPDATE: we must not run it."""
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    now = datetime.now(timezone.utc)
    async with factory() as seed:
        notif = await NotificationRepository(seed).create_notification(
            NotificationType.WEEKLY_DIGEST, "group@g.us", now - timedelta(minutes=1)
        )
        await seed.commit()
        notif_id = notif.id

    async with factory() as session:
        repo = NotificationRepository(session)
        original = session.execute
        state = {"done": False}

        async def racing_execute(stmt, *a, **kw):
            result = await original(stmt, *a, **kw)
            if not state["done"]:
                state["done"] = True  # after the candidate SELECT, a rival claims it
                await original(update(ScheduledNotification)
                               .where(ScheduledNotification.id == notif_id)
                               .values(status=NotificationStatus.CLAIMED))
            return result

        monkeypatch.setattr(session, "execute", racing_execute)
        assert await repo.claim_due_notifications(now) == []
