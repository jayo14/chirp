"""Two classes, one Chirp: digests and deadline changes stay inside the class they are about."""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.schemas.assignment import AssignmentClassification
from backend.app.models.admin_resource import AdminResource
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.change_request import ChangeRequest
from backend.app.models.notification import NotificationType, ScheduledNotification
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.group_directory import group_directory
from backend.app.services.notifications.digest import queue_weekly_digests
from backend.app.services.notifications.notification_service import NotificationService
from backend.app.services.orchestrator import WhatsAppOrchestrator

A, B = "a@g.us", "b@g.us"
REP_A, BOTH, STUDENT_A = (f"23480{n}@s.whatsapp.net" for n in ("11111111", "22222222", "33333333"))
SUPER = "2348000000000@s.whatsapp.net"


@pytest.fixture
async def classes(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "CLASS_GROUP_JID", A)
    test_session.add_all([
        AdminResource(kind="classes", name="A", status="active", data={"group_jid": A}),
        AdminResource(kind="classes", name="B", status="active", data={"group_jid": B}),
        AdminResource(kind="classes", name="Paused", status="inactive", data={"group_jid": "paused@g.us"})])
    repo = AssignmentRepository(test_session)
    ids = {}
    for group in (A, B):  # B is newer, so "latest match" would pick it
        made = await repo.create_assignment(
            course_code="CSC 301", course_title=None, title=f"Work of {group[0].upper()}", description="Do it", target_group_jid=group,
            deadline_at=datetime.now(timezone.utc) + timedelta(days=3), status=AssignmentStatus.PUBLISHED)
        ids[group] = made.id
    await test_session.commit()
    mock_gateway_client.list_groups = AsyncMock(return_value=[
        {"jid": A, "admins": [REP_A, BOTH], "members": [REP_A, BOTH, STUDENT_A]}, {"jid": B, "admins": [], "members": [BOTH]}])
    group_directory.clear()
    yield ids
    group_directory.clear()


async def _say(session, gateway, sender, chat=None):
    orchestrator = WhatsAppOrchestrator(gateway_client=gateway)
    found = AssignmentClassification(is_assignment_candidate=True, classification_type="deadline_update", confidence=0.95, reasoning="t", related_course_code="CSC 301")
    with patch.object(orchestrator.detection_service, "detect_assignment_intent", AsyncMock(return_value=found)):
        return await orchestrator.handle_incoming_message(IncomingWhatsAppWebhook(
            messageId=f"m-{sender}-{chat}", chatJid=chat or sender, senderJid=sender, isGroup=bool(chat),
            timestamp=int(datetime.now(timezone.utc).timestamp()), text="CSC 301 deadline moved to 20 December 2030"), session)


async def _years(session, ids):
    session.expire_all()
    repo = AssignmentRepository(session)
    return {g: (await repo.get_by_id(i)).deadline_at.year == 2030 for g, i in ids.items()}


@pytest.mark.asyncio
async def test_every_class_gets_its_own_digest(test_session, mock_gateway_client, classes):
    queued = await queue_weekly_digests(test_session, datetime.now(timezone.utc))
    assert [n.target_jid for n in queued] == [A, B]  # the default class once, paused classes never
    service = NotificationService(gateway_client=mock_gateway_client)
    for n in queued:
        assert await service.execute_notification(n, NotificationRepository(test_session), AssignmentRepository(test_session))
    sent = {c.kwargs["to"]: c.kwargs["text"] for c in mock_gateway_client.send_text.call_args_list}
    assert set(sent) == {A, B} and all("CSC 301" in t for t in sent.values())


@pytest.mark.asyncio
async def test_a_reps_private_change_stays_in_their_class(test_session, mock_gateway_client, classes):
    assert (await _say(test_session, mock_gateway_client, REP_A))["status"] == "updated_existing_assignment"
    assert await _years(test_session, classes) == {A: True, B: False}


@pytest.mark.asyncio
async def test_a_students_private_change_is_asked_about_in_their_class(test_session, mock_gateway_client, classes):
    assert (await _say(test_session, mock_gateway_client, STUDENT_A))["status"] == "change_awaiting_admin"
    asked = (await test_session.execute(select(ChangeRequest))).scalars().one()
    assert asked.assignment_id == classes[A]
    assert await _years(test_session, classes) == {A: False, B: False}


@pytest.mark.asyncio
@pytest.mark.parametrize("sender", [BOTH, SUPER])
async def test_a_course_in_two_classes_changes_nothing_and_asks(test_session, mock_gateway_client, classes, sender):
    assert (await _say(test_session, mock_gateway_client, sender))["reason"] == "course_in_several_classes"
    text = mock_gateway_client.send_text.call_args.kwargs["text"]
    assert "Work of A" in text and "Work of B" in text
    assert await _years(test_session, classes) == {A: False, B: False}


@pytest.mark.asyncio
async def test_running_one_class_gives_no_say_over_another(test_session, mock_gateway_client, classes):
    """Admin of A, ordinary member of B, and only B has the course: B's admins are asked."""
    repo = AssignmentRepository(test_session)
    (await repo.get_by_id(classes[A])).status = AssignmentStatus.OVERDUE
    await test_session.commit()
    assert (await _say(test_session, mock_gateway_client, BOTH))["status"] == "change_awaiting_admin"
    assert (await _years(test_session, classes))[B] is False


@pytest.mark.asyncio
async def test_a_group_message_never_touches_another_class(test_session, mock_gateway_client, classes):
    repo = AssignmentRepository(test_session)
    (await repo.get_by_id(classes[A])).status = AssignmentStatus.OVERDUE
    await test_session.commit()
    await _say(test_session, mock_gateway_client, REP_A, chat=A)
    assert (await _years(test_session, classes))[B] is False
