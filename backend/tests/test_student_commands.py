import pytest
from datetime import datetime, timezone, timedelta
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.services.student_commands.student_command_service import StudentCommandService


@pytest.mark.asyncio
async def test_student_upcoming_query(test_session):
    assign_repo = AssignmentRepository(test_session)
    student_service = StudentCommandService()

    # Create published assignment
    await assign_repo.create_assignment(
        course_code="CSC 301",
        course_title="Data Structures",
        title="Binary Trees",
        description="Implement binary search tree traversal",
        deadline_at=datetime.now(timezone.utc) + timedelta(days=2),
        status=AssignmentStatus.PUBLISHED,
    )
    await test_session.commit()

    reply = await student_service.handle_query(
        sender_jid="student@s.whatsapp.net",
        text="/upcoming",
        assignment_repo=assign_repo,
        class_scope=None,
    )

    assert "CSC 301" in reply
    assert "Binary Trees" in reply


@pytest.mark.asyncio
async def test_student_course_filter_query(test_session):
    assign_repo = AssignmentRepository(test_session)
    student_service = StudentCommandService()

    await assign_repo.create_assignment(
        course_code="ICT 305",
        course_title="Networking",
        title="Subnetting",
        description="Calculate IP subnets",
        deadline_at=datetime.now(timezone.utc) + timedelta(days=3),
        status=AssignmentStatus.PUBLISHED,
    )
    await test_session.commit()

    reply = await student_service.handle_query(
        sender_jid="student@s.whatsapp.net",
        text="/course ICT 305",
        assignment_repo=assign_repo,
        class_scope=None,
    )

    assert "ICT 305" in reply
    assert "Subnetting" in reply


@pytest.mark.asyncio
async def test_privacy_command(test_session):
    from backend.app.repositories.assignment_repo import AssignmentRepository
    from backend.app.services.student_commands.student_command_service import StudentCommandService

    reply = await StudentCommandService().handle_query("2348000000001@s.whatsapp.net", "/privacy", AssignmentRepository(test_session), class_scope=set())
    assert "PRIVACY" in reply and "AI service" in reply


async def _two_classes(session):
    repo = AssignmentRepository(session)
    for group, course, title in (("a@g.us", "CSC 301", "Trees"), ("b@g.us", "CSC 301", "Secret of B"), (None, "GST 101", "No group")):
        await repo.create_assignment(
            course_code=course, course_title=None, title=title, description="Do it", target_group_jid=group,
            deadline_at=datetime.now(timezone.utc) + timedelta(days=2), status=AssignmentStatus.PUBLISHED)
    await session.commit()
    return repo


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["/upcoming", "/course CSC 301", "what do we have due?"])
async def test_students_only_see_their_own_class(test_session, text):
    repo, service = await _two_classes(test_session), StudentCommandService()
    mine = await service.handle_query("s@s.whatsapp.net", text, repo, class_scope={"a@g.us"})
    assert "Trees" in mine and "Secret of B" not in mine and "No group" not in mine
    stranger = await service.handle_query("s@s.whatsapp.net", text, repo, class_scope=set())
    assert "couldn't match you" in stranger and "Trees" not in stranger


@pytest.mark.asyncio
async def test_work_without_a_group_belongs_to_the_default_class(test_session, monkeypatch):
    from backend.app.core.config import settings
    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "a@g.us")
    repo = await _two_classes(test_session)
    now = datetime.now(timezone.utc)
    assert {a.title for a in await repo.list_active_upcoming(now, {"a@g.us"})} == {"Trees", "No group"}
    assert {a.title for a in await repo.list_active_upcoming(now, {"b@g.us"})} == {"Secret of B"}
    assert len(await repo.list_active_upcoming(now)) == 3


@pytest.mark.asyncio
async def test_member_groups_limits_private_answers(test_session, mock_gateway_client, monkeypatch):
    """Through the real message path: the group list from WhatsApp decides what a private /upcoming shows."""
    from unittest.mock import AsyncMock
    from backend.app.core.config import settings
    from backend.app.models.admin_resource import AdminResource
    from backend.app.schemas.webhook import IncomingWhatsAppWebhook
    from backend.app.services.group_directory import group_directory
    from backend.app.services.orchestrator import WhatsAppOrchestrator

    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "default@g.us")
    await _two_classes(test_session)
    test_session.add_all([AdminResource(kind="classes", name=g, status="active", data={"group_jid": f"{g}@g.us"}) for g in "ab"])
    await test_session.commit()
    mock_gateway_client.list_groups = AsyncMock(return_value=[
        {"jid": "a@g.us", "admins": [], "members": ["2348077777777@s.whatsapp.net"]},
        {"jid": "b@g.us", "admins": [], "members": ["888@lid"]}])
    group_directory.clear()
    try:
        for i, (who, sees, hidden) in enumerate([("2348077777777", "Trees", "Secret of B"), ("2348088888888", "Secret of B", "Trees"),
                                                 ("2348099999999", "couldn't match you", "Trees")]):
            jid, chat = f"{who}@s.whatsapp.net", f"{who[-3:]}@lid"
            await WhatsAppOrchestrator(gateway_client=mock_gateway_client).handle_incoming_message(IncomingWhatsAppWebhook(
                messageId=f"q{i}", chatJid=chat, senderJid=jid, isGroup=False,
                timestamp=int(datetime.now(timezone.utc).timestamp()), text="/upcoming"), test_session)
            reply = mock_gateway_client.send_text.call_args.kwargs["text"]
            assert sees in reply and hidden not in reply
    finally:
        group_directory.clear()
