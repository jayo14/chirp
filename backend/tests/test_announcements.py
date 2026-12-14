from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import pytest

from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services.command_links import link
from backend.app.services.orchestrator import WhatsAppOrchestrator


def published(**kw):
    return Assignment(course_code="CSC 301", course_title="Data Structures", title="Stack project", description="Build a stack",
                      questions=["Implement push", "Implement pop"], status=AssignmentStatus.PUBLISHED,
                      deadline_at=datetime.now(timezone.utc) + timedelta(hours=20), target_group_jid=settings.CLASS_GROUP_JID,
                      last_announced_message_id="ANN1", last_announced_at=datetime.now(timezone.utc) - timedelta(hours=1), **kw)


def test_command_links_are_tappable():
    assert link("2349000000000", "/approve AB12") == "https://wa.me/2349000000000?text=%2Fapprove%20AB12"
    assert link(None, "/help") == "`/help`"


@pytest.mark.asyncio
async def test_reminder_sends_course_and_deadline_then_questions(mock_gateway_client):
    mock_gateway_client.send_text = AsyncMock(side_effect=[{"success": True, "messageId": "R1"}, {"success": True, "messageId": "R2"}])
    first = await PublishingService(gateway_client=mock_gateway_client).send_reminder(published(), "g@g.us")
    assert first == "R1"
    header, questions = [c.kwargs["text"] for c in mock_gateway_client.send_text.call_args_list]
    assert "CSC 301 – Data Structures" in header and "Deadline" in header and "push" not in header
    assert "1. Implement push" in questions and "2. Implement pop" in questions


@pytest.mark.asyncio
async def test_group_question_points_to_the_earlier_announcement(test_session, mock_gateway_client):
    test_session.add(published())
    await test_session.commit()
    orchestrator = WhatsAppOrchestrator(gateway_client=mock_gateway_client)
    msg = IncomingWhatsAppWebhook(messageId="q1", chatJid=settings.CLASS_GROUP_JID, senderJid="2348011112222@s.whatsapp.net", isGroup=True,
                                  timestamp=int(datetime.now(timezone.utc).timestamp()), text="what's the CSC 301 assignment again?")
    res = await orchestrator.handle_incoming_message(msg, test_session)
    assert res["status"] == "pointed_to_announcement"
    sent = mock_gateway_client.send_text.call_args.kwargs
    assert sent["quoted_message_id"] == "ANN1" and sent["mentions"] == ["2348011112222@s.whatsapp.net"] and "@2348011112222" in sent["text"]


@pytest.mark.asyncio
async def test_old_announcement_is_not_pointed_to(test_session, mock_gateway_client):
    a = published()
    a.last_announced_at = datetime.now(timezone.utc) - timedelta(days=3)
    test_session.add(a)
    await test_session.commit()
    msg = IncomingWhatsAppWebhook(messageId="q2", chatJid=settings.CLASS_GROUP_JID, senderJid="2348011112222@s.whatsapp.net", isGroup=True,
                                  timestamp=int(datetime.now(timezone.utc).timestamp()), text="what's the assignment for CSC 301?")
    res = await WhatsAppOrchestrator(gateway_client=mock_gateway_client).handle_incoming_message(msg, test_session)
    assert res["status"] != "pointed_to_announcement"
