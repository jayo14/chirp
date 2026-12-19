"""Real chat lines that used to become junk assignments, or got the same "not an assignment" reply four times."""
from unittest.mock import AsyncMock, patch

import pytest

from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.services.assignment_extraction.heuristics import has_assignment_substance, is_request_for_assignment
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.tests.test_chat_experience import ADMIN, STUDENT, assignments, chirp, msg, sent_to  # noqa: F401

REQUESTS = [
    "make person drop all assignment questions abeg.",
    "Omooor ogaa oo, so no body see assignment questions drop",
    "Thank you. Do we have assignment to submit?",
    "Questiond abeg",
    "anyone have the assignment questions pls",
]
REAL_ASSIGNMENTS = [
    "SEN 301 assignment questions.",
    "Assignment: CSC 301 write a stack in C. Submit tomorrow 5pm",
    "1. Define a stack\n2. Implement push and pop\n3. Explain overflow",
]


@pytest.mark.parametrize("text", REQUESTS)
def test_requests_for_the_questions_are_recognised(text):
    assert is_request_for_assignment(text)


@pytest.mark.parametrize("text", REAL_ASSIGNMENTS + ["Last SEN 301 assignment."])
def test_real_assignments_are_not_mistaken_for_requests(text):
    assert not is_request_for_assignment(text)


def test_substance_needs_a_course_a_deadline_or_a_real_body():
    deadlines = DeadlineService()
    assert has_assignment_substance("SEN 301 assignment questions.", deadlines)
    assert has_assignment_substance("submit by tomorrow 5pm", deadlines)
    assert has_assignment_substance("1. a\n2. b\n3. c", deadlines)
    assert not has_assignment_substance("Omooor ogaa oo, so no body see questions drop", deadlines)


def test_a_null_course_or_title_from_the_model_is_filled_in_not_rejected():
    info = ExtractedAssignmentInfo.model_validate(
        {"course_code": None, "assignment_title": None, "description": None, "questions": None})
    assert info.course_code == "UNKNOWN" and info.assignment_title == "Assignment"
    assert info.description == "" and info.questions == []


@pytest.fixture
def ai_says_assignment(chirp):
    """The classifier wrongly calls every message a new assignment, as it did on 14 Dec."""
    detector = AsyncMock()
    detector.detect_assignment_intent.return_value = AssignmentClassification(
        is_assignment_candidate=True, classification_type="new_assignment", confidence=0.93)
    chirp.detection_service = detector
    return chirp


@pytest.mark.asyncio
async def test_a_remark_the_ai_calls_an_assignment_is_not_saved(ai_says_assignment, test_session):
    res = await ai_says_assignment.handle_incoming_message(
        msg("Omooor ogaa oo, so no body see questions drop", sender=ADMIN), test_session)
    assert res["status"] == "ignored"
    assert await assignments(test_session) == []


@pytest.mark.asyncio
async def test_repeated_chatter_gets_one_reply_not_four(chirp, test_session, mock_gateway_client):
    for text in ["I tire we just dey shout assignment no questions", "Omooor ogaa oo, assignment questions abeg",
                 "Questiond abeg", "make person drop all assignment questions abeg."]:
        await chirp.handle_incoming_message(msg(text, sender=ADMIN), test_session)
    assert len(sent_to(mock_gateway_client, ADMIN)) == 1
    assert await assignments(test_session) == []


@pytest.mark.asyncio
async def test_a_request_in_the_group_with_nothing_announced_is_left_alone(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(
        msg("Omooor ogaa oo, so no body see assignment questions drop", sender=STUDENT, group=True), test_session)
    assert res["status"] == "ignored"
    assert await assignments(test_session) == []
    assert mock_gateway_client.send_text.await_count == 0


def test_a_bare_day_with_no_word_about_the_work_is_chatter():
    deadlines = DeadlineService()
    assert not has_assignment_substance("Friday me don move sha make Dem no vex", deadlines)
    assert has_assignment_substance("workbook due friday", deadlines)


def test_years_and_small_words_are_not_course_codes():
    from backend.app.services.assignment_extraction.heuristics import find_course_codes
    assert find_course_codes("Submit by 2026-12-20 17:00") == []
    assert find_course_codes("NYSC 2023 camp, at 1700 hrs") == []
    assert find_course_codes("CSC 301 and ICT-305 due by 2026") == ["CSC301", "ICT305"]


@pytest.mark.asyncio
async def test_an_admin_forwarding_the_groups_message_does_not_make_a_second_card(chirp, test_session, mock_gateway_client):
    text = "CSC 301 Week 1-7 assignment, submit by 21 December 2026 5pm"
    first = await chirp.handle_incoming_message(msg(text, sender=STUDENT, group=True), test_session)
    group = (await assignments(test_session))[0].target_group_jid
    forwarded = msg(text, sender=ADMIN)

    from backend.app.services import orchestrator
    with patch.object(orchestrator, "class_group_for_course", AsyncMock(return_value=group)):
        second = await chirp.handle_incoming_message(forwarded, test_session)

    assert second["status"] == "duplicate_merged"
    assert second["assignment_id"] == first["assignment_id"]
    assert len(await assignments(test_session)) == 1
    assert first["short_code"] in sent_to(mock_gateway_client, ADMIN)[-1]
