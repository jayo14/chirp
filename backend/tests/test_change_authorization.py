from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.notification import NotificationType, ScheduledNotification
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.orchestrator import WhatsAppOrchestrator

GROUP = "120363028392039203@g.us"
ADMIN = "2348000000000@s.whatsapp.net"
STUDENT = "2348099999999@s.whatsapp.net"


def _msg(mid: str, sender: str, text: str) -> IncomingWhatsAppWebhook:
    return IncomingWhatsAppWebhook(
        messageId=mid, chatJid=GROUP, senderJid=sender, isGroup=True,
        timestamp=int(datetime.now(timezone.utc).timestamp()), text=text,
    )


async def _published(session):
    repo = AssignmentRepository(session)
    a = await repo.create_assignment(
        course_code="CSC 301", course_title="Algorithms", title="Stacks",
        description="Do it", status=AssignmentStatus.PUBLISHED,
    )
    await session.commit()
    return a


@pytest.mark.asyncio
async def test_student_cannot_cancel_or_move_deadline(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "INITIAL_ADMIN_JIDS", ADMIN)
    a = await _published(test_session)
    orch = WhatsAppOrchestrator(gateway_client=mock_gateway_client)

    await orch.handle_incoming_message(_msg("m1", STUDENT, "CSC 301 assignment is cancelled"), test_session)
    await orch.handle_incoming_message(_msg("m2", STUDENT, "CSC 301 deadline moved to Friday"), test_session)

    await test_session.refresh(a)
    assert a.status == AssignmentStatus.PUBLISHED
    assert a.deadline_at is None
    notified = [c.kwargs["to"] for c in mock_gateway_client.send_text.call_args_list]
    assert ADMIN in notified and GROUP not in notified
    sent = (await test_session.execute(select(ScheduledNotification))).scalars().all()
    assert sent == []


@pytest.mark.asyncio
async def test_admin_cancellation_is_applied_via_outbox(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "INITIAL_ADMIN_JIDS", ADMIN)
    a = await _published(test_session)
    orch = WhatsAppOrchestrator(gateway_client=mock_gateway_client)

    res = await orch.handle_incoming_message(_msg("m3", ADMIN, "CSC 301 assignment cancelled"), test_session)

    assert res["status"] == "updated_existing_assignment"
    await test_session.refresh(a)
    assert a.status == AssignmentStatus.CANCELLED
    queued = (await test_session.execute(select(ScheduledNotification))).scalars().all()
    assert [n.notification_type for n in queued] == [NotificationType.ASSIGNMENT_UPDATE]
    mock_gateway_client.send_text.assert_not_called()
