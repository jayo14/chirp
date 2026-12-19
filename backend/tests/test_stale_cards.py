"""Cards nobody reviews are rejected in bulk by an admin, or automatically once they are old."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import update

from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.assignment_review.review_service import ReviewService


async def make(repo, code, age_hours=0.0, status=AssignmentStatus.PENDING_REVIEW):
    a = await repo.create_assignment(
        course_code=code, course_title=None, title=f"{code} work", description="d",
        deadline_at=datetime.now(timezone.utc) + timedelta(days=2), status=status)
    stamp = datetime.now(timezone.utc) - timedelta(hours=age_hours)
    ident, short = a.id, a.short_code
    await repo.session.execute(update(Assignment).where(Assignment.id == ident).values(created_at=stamp, updated_at=stamp))
    await repo.session.commit()
    return SimpleNamespace(id=ident, short_code=short)


async def status_of(session, a):
    ident = a.id  # read before expire_all: an expired object cannot lazy-load in async code
    session.expire_all()
    return (await AssignmentRepository(session).get_by_id(ident)).status


@pytest.mark.asyncio
async def test_old_cards_expire_and_fresh_ones_stay(test_session):
    repo, notes = AssignmentRepository(test_session), NotificationRepository(test_session)
    old, fresh = await make(repo, "CSC301", age_hours=60), await make(repo, "ICT305", age_hours=2)
    service = ReviewService(gateway_client=AsyncMock())
    expired = await service.expire_stale(repo, notes, max_age_hours=48)
    await test_session.commit()
    assert len(expired) == 1
    assert await status_of(test_session, old) == AssignmentStatus.REJECTED
    assert await status_of(test_session, fresh) == AssignmentStatus.PENDING_REVIEW


@pytest.mark.asyncio
async def test_zero_hours_turns_expiry_off(test_session):
    repo, notes = AssignmentRepository(test_session), NotificationRepository(test_session)
    old = await make(repo, "CSC301", age_hours=500)
    assert await ReviewService(gateway_client=AsyncMock()).expire_stale(repo, notes, max_age_hours=0) == []
    assert await status_of(test_session, old) == AssignmentStatus.PENDING_REVIEW


@pytest.mark.asyncio
async def test_published_cards_never_expire(test_session):
    repo, notes = AssignmentRepository(test_session), NotificationRepository(test_session)
    live = await make(repo, "CSC301", age_hours=500, status=AssignmentStatus.PUBLISHED)
    await ReviewService(gateway_client=AsyncMock()).expire_stale(repo, notes, max_age_hours=48)
    assert await status_of(test_session, live) == AssignmentStatus.PUBLISHED


@pytest.mark.asyncio
async def test_reject_many_rejects_every_waiting_card(test_session):
    repo, notes = AssignmentRepository(test_session), NotificationRepository(test_session)
    cards = [await make(repo, c) for c in ("CSC301", "ICT305", "SEN301")]
    done = await ReviewService(gateway_client=AsyncMock()).reject_many(cards, "admin", repo, notes)
    await test_session.commit()
    assert done == 3
    assert {await status_of(test_session, c) for c in cards} == {AssignmentStatus.REJECTED}


@pytest.mark.asyncio
async def test_scheduler_tick_clears_old_cards_and_tells_admins(test_engine, test_session, mock_gateway_client, monkeypatch):
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
    from backend.app.core.config import settings
    from backend.app.scheduler.job_runner import SchedulerService
    from backend.app.services.notifications.notification_service import NotificationService

    monkeypatch.setattr(settings, "INITIAL_ADMIN_JIDS", "2348000000000@s.whatsapp.net")
    repo = AssignmentRepository(test_session)
    old, fresh = await make(repo, "CSC301", age_hours=100), await make(repo, "ICT305", age_hours=1)
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    await SchedulerService(
        notification_service=NotificationService(gateway_client=mock_gateway_client), session_maker=factory).tick()

    assert await status_of(test_session, old) == AssignmentStatus.REJECTED
    assert await status_of(test_session, fresh) == AssignmentStatus.PENDING_REVIEW
    texts = [c[1]["text"] for c in mock_gateway_client.send_text.call_args_list]
    assert any("Cleared 1 old card" in t for t in texts)
