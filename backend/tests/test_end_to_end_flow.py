"""Full message flow: WhatsApp group message -> detection/extraction -> admin review via the REST API
-> publication to the class group -> 24h reminder delivery by the scheduler -> student query."""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.api.routes.assignments import get_review_service
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.audit import AdminAuditEvent
from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.scheduler.job_runner import SchedulerService
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services.assignment_review.review_service import ReviewService
from backend.app.services.group_directory import group_directory
from backend.app.services.notifications.notification_service import NotificationService
from backend.app.services.orchestrator import WhatsAppOrchestrator

GROUP = settings.CLASS_GROUP_JID
H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


def _msg(message_id, text, *, group=True, sender="2348099999999@s.whatsapp.net"):
    return IncomingWhatsAppWebhook(
        messageId=message_id, chatJid=GROUP if group else sender, senderJid=sender, senderName="Student",
        isGroup=group, timestamp=int(datetime.now(timezone.utc).timestamp()), text=text,
    )


@pytest.mark.asyncio
async def test_message_to_published_assignment_to_reminder(test_engine, test_session, mock_gateway_client):
    publishing = PublishingService(gateway_client=mock_gateway_client)
    review = ReviewService(gateway_client=mock_gateway_client, publishing_service=publishing)
    orchestrator = WhatsAppOrchestrator(review_service=review, publishing_service=publishing, gateway_client=mock_gateway_client)

    # 1. A student posts an assignment in the class group.
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=3)).strftime("%Y-%m-%d")
    queued = await orchestrator.handle_incoming_message(
        _msg("e2e-1", f"Assignment: CSC 301 Stack Implementation. Implement a stack using arrays. Submit by {tomorrow} 17:00."),
        test_session,
    )
    assert queued["status"] == "queued_for_review" and queued["course"] == "CSC 301"
    assignment_id = queued["assignment_id"]
    # Nothing is published before an admin approves.
    assert not [c for c in mock_gateway_client.send_text.call_args_list if c[1]["to"] == GROUP]

    # 2. Re-delivery of the same WhatsApp message is ignored (idempotency).
    again = await orchestrator.handle_incoming_message(_msg("e2e-1", "Assignment: CSC 301 duplicate"), test_session)
    assert again["status"] == "skipped"

    # 3. An admin approves through the REST API (as the dashboard does).
    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_review_service] = lambda: review
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            detail = await client.get(f"/api/v1/assignments/{assignment_id}", headers=H)
            assert detail.status_code == 200 and detail.json()["status"] == "pending_review"
            approved = await client.post(f"/api/v1/assignments/{assignment_id}/approve", json={}, headers={**H, "X-Admin-Actor": "dashboard-admin"})
            assert approved.status_code == 200, approved.text
            # Approving twice must not publish twice.
            second = await client.post(f"/api/v1/assignments/{assignment_id}/approve", json={}, headers=H)
            assert second.status_code == 400
    finally:
        app.dependency_overrides.clear()

    # 4. It is published to the class group exactly once and the action is audited.
    assignment = (await test_session.execute(select(Assignment).where(Assignment.id == assignment_id))).scalar_one()
    await test_session.refresh(assignment)
    assert assignment.status == AssignmentStatus.PUBLISHED
    group_posts = [c for c in mock_gateway_client.send_text.call_args_list + mock_gateway_client.send_media.call_args_list if c[1].get("to") == GROUP]
    assert len(group_posts) == 1 and "CSC 301" in str(group_posts[0])
    audit = (await test_session.execute(select(AdminAuditEvent).where(AdminAuditEvent.action == "assignment.approved"))).scalars().all()
    assert len(audit) == 1 and audit[0].actor == "dashboard-admin"

    # 5. A 24h reminder was scheduled; when due, the scheduler delivers it exactly once.
    reminders = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == assignment_id, ScheduledNotification.notification_type == NotificationType.REMINDER_24H))).scalars().all()
    assert len(reminders) == 1
    reminders[0].scheduled_for = datetime.now(timezone.utc) - timedelta(minutes=1)
    await test_session.commit()

    mock_gateway_client.send_text.reset_mock()
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    scheduler = SchedulerService(
        notification_service=NotificationService(gateway_client=mock_gateway_client, publishing_service=publishing),
        session_maker=factory,
    )
    await scheduler.tick()
    await scheduler.tick()
    sent = [c[1] for c in mock_gateway_client.send_text.call_args_list if c[1]["to"] == GROUP and "REMINDER" in c[1]["text"]]
    assert len(sent) == 1
    await test_session.refresh(reminders[0])
    assert reminders[0].status == NotificationStatus.SENT

    # 6. A student asks what is due and sees it.
    mock_gateway_client.send_text.reset_mock()
    student = "2348077777777@s.whatsapp.net"
    mock_gateway_client.list_groups = AsyncMock(return_value=[{"jid": GROUP, "admins": [], "members": [student]}])
    group_directory.clear()
    reply = await orchestrator.handle_incoming_message(_msg("e2e-2", "/upcoming", group=False, sender=student), test_session)
    texts = [c[1]["text"] for c in mock_gateway_client.send_text.call_args_list if c[1]["to"] == student]
    assert texts and "CSC 301" in texts[0], reply
    group_directory.clear()


@pytest.mark.asyncio
async def test_rejected_assignment_is_never_published_or_reminded(test_session, mock_gateway_client):
    publishing = PublishingService(gateway_client=mock_gateway_client)
    review = ReviewService(gateway_client=mock_gateway_client, publishing_service=publishing)
    orchestrator = WhatsAppOrchestrator(review_service=review, publishing_service=publishing, gateway_client=mock_gateway_client)
    queued = await orchestrator.handle_incoming_message(_msg("e2e-rej", "Assignment: CSC 305 do the worksheet. Due Friday."), test_session)
    assert queued["status"] == "queued_for_review"

    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_review_service] = lambda: review
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(f"/api/v1/assignments/{queued['assignment_id']}/reject", json={"reason": "Not an assignment"}, headers=H)
            assert res.status_code == 200, res.text
    finally:
        app.dependency_overrides.clear()

    assert not [c for c in mock_gateway_client.send_text.call_args_list if c[1]["to"] == GROUP]
    pending = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == queued["assignment_id"], ScheduledNotification.status == NotificationStatus.PENDING))).scalars().all()
    assert pending == []
