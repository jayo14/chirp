"""Maintenance switches: nothing goes out to a paused chat, and people are told why."""
from datetime import datetime, timedelta, timezone

import pytest

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.core import database
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services import maintenance
from backend.app.services.notifications.notification_service import NotificationService

GROUP = "120363000000000001@g.us"
OTHER = "120363000000000002@g.us"
PERSON = "2348099999999@s.whatsapp.net"


@pytest.mark.asyncio
async def test_group_switch_pauses_only_that_group(test_session):
    await maintenance.set_paused(test_session, True, GROUP)
    assert await maintenance.is_paused(test_session, GROUP)
    assert not await maintenance.is_paused(test_session, OTHER)
    assert not await maintenance.is_paused(test_session, PERSON)
    assert await maintenance.state(test_session) == {"all": False, "groups": [GROUP]}


@pytest.mark.asyncio
async def test_global_switch_pauses_every_chat_and_can_be_lifted(test_session):
    await maintenance.set_paused(test_session, True)
    assert await maintenance.is_paused(test_session, GROUP)
    assert await maintenance.is_paused(test_session, PERSON)
    await maintenance.set_paused(test_session, False)
    assert not await maintenance.is_paused(test_session, GROUP)
    assert await maintenance.state(test_session) == {"all": False, "groups": []}


@pytest.fixture
def switches(test_engine, monkeypatch):
    """Point the session-less check at the test database."""
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    monkeypatch.setattr(database, "async_session_maker", factory)

    async def flip(paused, group_jid=None):
        async with factory() as session:
            await maintenance.set_paused(session, paused, group_jid)
            await session.commit()

    return flip


@pytest.mark.asyncio
async def test_gateway_client_sends_nothing_to_a_paused_group(switches):
    await switches(True, GROUP)
    client = WhatsAppGatewayClient(base_url="http://127.0.0.1:1", secret="x")
    assert (await client.send_text(to=GROUP, text="hi"))["paused"]
    assert (await client.send_media(to=GROUP, media_type="image", media_base64="aGk="))["paused"]
    assert (await client.send_buttons(to=GROUP, text="hi", buttons=[{"id": "a", "text": "A"}]))["paused"]
    # Another chat, and the notice itself, still try the gateway (nothing listens here, so they just fail).
    assert "paused" not in await client.send_text(to=OTHER, text="hi")
    assert "paused" not in await client.send_text(to=GROUP, text="notice", during_maintenance=True)


async def _due(session, kind, **extra):
    row = ScheduledNotification(
        notification_type=kind, target_jid=GROUP, status=NotificationStatus.CLAIMED,
        scheduled_for=datetime.now(timezone.utc), **extra)
    session.add(row)
    await session.commit()
    return row


@pytest.mark.asyncio
async def test_scheduled_messages_wait_without_using_a_retry(test_session, mock_gateway_client):
    await maintenance.set_paused(test_session, True, GROUP)
    row = await _due(test_session, NotificationType.ASSIGNMENT_UPDATE, payload={"text": "moved"})
    service = NotificationService(gateway_client=mock_gateway_client)
    repos = NotificationRepository(test_session), AssignmentRepository(test_session)

    assert await service.execute_notification(row, *repos) is False
    assert (row.status, row.retry_count) == (NotificationStatus.PENDING, 0)
    mock_gateway_client.send_text.assert_not_called()

    await maintenance.set_paused(test_session, False, GROUP)
    assert await service.execute_notification(row, *repos) is True
    mock_gateway_client.send_text.assert_called_once()


@pytest.mark.asyncio
async def test_a_held_reminder_is_dropped_once_its_deadline_has_passed(test_session, mock_gateway_client):
    assignment = Assignment(
        course_code="SEN301", title="Problem set", description="Answer all", status=AssignmentStatus.PUBLISHED,
        deadline_at=datetime.now(timezone.utc) - timedelta(hours=1))
    test_session.add(assignment)
    await test_session.commit()
    await maintenance.set_paused(test_session, True)
    row = await _due(test_session, NotificationType.REMINDER_24H, assignment_id=assignment.id)
    service = NotificationService(gateway_client=mock_gateway_client)
    repos = NotificationRepository(test_session), AssignmentRepository(test_session)

    await service.execute_notification(row, *repos)
    await maintenance.set_paused(test_session, False)
    assert await service.execute_notification(row, *repos) is False
    assert row.status == NotificationStatus.CANCELLED
    mock_gateway_client.send_text.assert_not_called()
