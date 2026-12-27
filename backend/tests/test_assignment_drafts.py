"""ChirpAgent drafts: only reviewed work, only for the class, written once, and always labelled as a draft."""
import io
from unittest.mock import AsyncMock

import pytest
from docx import Document
from sqlalchemy import select

from backend.app.core.exceptions import AIExtractionException
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.draft import AssignmentDraft
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.services.drafting.draft_service import NOTICE, DraftError, DraftService, build_docx
from backend.app.services.group_directory import group_directory
from backend.app.services.orchestrator import WhatsAppOrchestrator
from backend.tests.test_chat_experience import GROUP, STUDENT, msg, sent_to

OUTSIDER = "2348011111111@s.whatsapp.net"


class Writer:
    def __init__(self, fail=False):
        self.calls, self.fail = 0, fail

    async def generate_text(self, prompt):
        self.calls += 1
        if self.fail:
            raise AIExtractionException("down")
        return "# Question 1\nA stack is last in, first out. [CHECK: lecture notes]\n- example"


@pytest.fixture(autouse=True)
def members(monkeypatch):
    async def fake_groups(self, gateway, force=False):
        return [{"jid": GROUP, "subject": "Class", "admins": [], "members": [STUDENT]}]

    monkeypatch.setattr(type(group_directory), "groups", fake_groups)


async def make(session, status=AssignmentStatus.PUBLISHED, code="CSC 301", title="Stacks"):
    assignment = await AssignmentRepository(session).create_assignment(
        course_code=code, course_title=None, title=title, description="Explain stacks and queues with one example each.",
        questions=["1. What is a stack?"], deadline_at=None, deadline_clarification_needed=True,
        submission_instructions=None, target_group_jid=GROUP)
    assignment.status = status
    await session.commit()
    return assignment


def chirp_with(gateway, writer):
    return WhatsAppOrchestrator(gateway_client=gateway, draft_service=DraftService(writer))


@pytest.mark.asyncio
async def test_student_gets_a_labelled_word_draft_written_once(test_session, mock_gateway_client):
    await make(test_session)
    writer = Writer()
    chirp = chirp_with(mock_gateway_client, writer)
    for _ in range(2):
        result = await chirp.handle_incoming_message(msg("/draft csc301", sender=STUDENT), test_session)
        assert result["status"] == "draft_sent"
    assert writer.calls == 1
    sent = mock_gateway_client.send_media.call_args.kwargs
    assert sent["to"] == STUDENT and sent["file_name"].endswith("-draft.docx") and NOTICE in sent["caption"]


@pytest.mark.asyncio
async def test_someone_outside_the_class_gets_nothing(test_session, mock_gateway_client):
    await make(test_session)
    writer = Writer()
    result = await chirp_with(mock_gateway_client, writer).handle_incoming_message(msg("/draft CSC 301", sender=OUTSIDER), test_session)
    assert result["status"] == "draft_not_found" and writer.calls == 0
    mock_gateway_client.send_media.assert_not_called()


@pytest.mark.asyncio
async def test_unreviewed_work_is_never_drafted(test_session, mock_gateway_client):
    assignment = await make(test_session, status=AssignmentStatus.PENDING_REVIEW)
    writer = Writer()
    with pytest.raises(DraftError):
        await DraftService(writer).get_or_create(test_session, assignment, "admin")
    assert writer.calls == 0


@pytest.mark.asyncio
async def test_two_matches_asks_which(test_session, mock_gateway_client):
    await make(test_session)
    await make(test_session, title="Queues")
    result = await chirp_with(mock_gateway_client, Writer()).handle_incoming_message(msg("/draft CSC 301", sender=STUDENT), test_session)
    assert result["status"] == "draft_needs_choice"
    assert "Queues" in sent_to(mock_gateway_client, STUDENT)[-1]


@pytest.mark.asyncio
async def test_a_failed_model_saves_nothing(test_session, mock_gateway_client):
    await make(test_session)
    result = await chirp_with(mock_gateway_client, Writer(fail=True)).handle_incoming_message(
        msg("/draft CSC 301", sender=STUDENT), test_session)
    assert result["status"] == "draft_failed"
    assert (await test_session.execute(select(AssignmentDraft))).scalars().all() == []


@pytest.mark.asyncio
async def test_an_edited_assignment_gets_a_new_draft(test_session):
    assignment = await make(test_session)
    writer = Writer()
    service = DraftService(writer)
    await service.get_or_create(test_session, assignment, "admin")
    assignment.description = "Explain binary trees and give two traversal examples."
    await test_session.commit()
    assert await service.existing(test_session, assignment) is None
    draft = await service.get_or_create(test_session, assignment, "admin")
    assert writer.calls == 2
    text = "\n".join(p.text for p in Document(io.BytesIO(build_docx(assignment, draft.content))).paragraphs)
    assert NOTICE in text and "Question 1" in text


@pytest.fixture(autouse=True)
def free_drafts(monkeypatch):
    """These tests are about drafting; charging is covered in test_wallet_and_changes."""
    from backend.app.core.config import settings
    monkeypatch.setattr(settings, "DRAFT_BASE_PRICE", 0)
