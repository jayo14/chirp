"""How Chirp behaves in a chat: one tidy reply per submission, questions when unsure, nothing sent before approval."""
import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.scheduler.job_runner import SchedulerService
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.assignment_extraction.heuristics import heuristic_extract
from backend.app.services.assignment_publishing.publishing_service import PublishingService
from backend.app.services.assignment_review.review_service import ReviewService
from backend.app.services.deadline_management.deadline_service import DeadlineService
from backend.app.services.group_directory import group_directory
from backend.app.services.notifications.notification_service import NotificationService
from backend.app.services.orchestrator import WhatsAppOrchestrator

GROUP = settings.CLASS_GROUP_JID
ADMIN = "2348000000000@s.whatsapp.net"
STUDENT = "2348099999999@s.whatsapp.net"
_counter = iter(range(10_000))


def msg(text, *, sender=ADMIN, group=False, quoted=None):
    return IncomingWhatsAppWebhook(
        messageId=f"chat-{next(_counter)}", chatJid=GROUP if group else sender, senderJid=sender, senderName="CodeGallantX",
        isGroup=group, timestamp=int(datetime.now(timezone.utc).timestamp()), text=text, quotedMessage=quoted,
    )


@pytest.fixture
def chirp(mock_gateway_client, monkeypatch):
    async def fake_groups(self, gateway, force=False):
        return [{"jid": GROUP, "subject": "Class", "admins": []}]

    monkeypatch.setattr(type(group_directory), "groups", fake_groups)
    publishing = PublishingService(gateway_client=mock_gateway_client)
    review = ReviewService(gateway_client=mock_gateway_client, publishing_service=publishing)
    return WhatsAppOrchestrator(review_service=review, publishing_service=publishing, gateway_client=mock_gateway_client)


def sent_to(gateway, jid):
    return [c[1]["text"] for c in gateway.send_text.call_args_list if c[1]["to"] == jid]


async def assignments(session):
    session.expire_all()
    return (await session.execute(select(Assignment))).scalars().all()


# ---- the transcript that started this ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_burst_of_three_messages_becomes_one_assignment_and_one_reply(chirp, test_engine, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "REPLY_DEBOUNCE_SECONDS", 0.6)
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def send(text, delay):
        await asyncio.sleep(delay)
        async with factory() as session:
            return await chirp.handle_incoming_message(msg(text), session)

    results = await asyncio.gather(
        send("SEN 301 assignment questions.", 0),
        send("SEN 301 Problem Statement.", 0.15),
        send("Submission today", 0.3),
    )

    async with factory() as session:
        rows = await assignments(session)
    assert len(rows) == 1, "three messages about the same course are one assignment"
    assert "merged_followup" in [r["status"] for r in results]
    replies = sent_to(mock_gateway_client, ADMIN)
    assert len(replies) == 1, replies
    assert "Published" in replies[0] and "SEN 301" in replies[0] and "Today" in replies[0]
    assert "AIExtraction" not in replies[0] and "MANUAL_REVIEW" not in replies[0]
    assert len(sent_to(mock_gateway_client, GROUP)) == 1


@pytest.mark.asyncio
async def test_hi_gets_a_greeting_but_a_short_assignment_message_does_not(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("Yo"), test_session)
    greeting = sent_to(mock_gateway_client, ADMIN)
    assert len(greeting) == 1 and "recognised" in greeting[0]

    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("SEN 301 assignment."), test_session)
    assert res["status"] != "command_handled"
    replies = sent_to(mock_gateway_client, ADMIN)
    assert len(replies) == 1 and "recognised" not in replies[0]


# ---- asking instead of guessing -----------------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_unknown_deadline_is_asked_once_then_answered_in_plain_words(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("SEN 301 assignment questions."), test_session)
    assert res["status"] == "awaiting_deadline"
    asked = sent_to(mock_gateway_client, ADMIN)
    assert len(asked) == 1 and "When is it due" in asked[0] and res["short_code"] in asked[0]
    assert not sent_to(mock_gateway_client, GROUP), "nothing reaches the class before the deadline is known"

    mock_gateway_client.send_text.reset_mock()
    answer = await chirp.handle_incoming_message(msg("friday 5pm"), test_session)
    assert answer["status"] == "published_for_admin"
    done = sent_to(mock_gateway_client, ADMIN)
    assert len(done) == 1 and "Published" in done[0] and "Friday, 5:00 PM" in done[0]
    assert len(sent_to(mock_gateway_client, GROUP)) == 1

    (assignment,) = await assignments(test_session)
    assert assignment.status == AssignmentStatus.PUBLISHED and not assignment.deadline_clarification_needed
    live = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == assignment.id,
        ScheduledNotification.notification_type == NotificationType.REMINDER_24H,
        ScheduledNotification.status == NotificationStatus.PENDING))).scalars().all()
    assert len(live) == 1


@pytest.mark.asyncio
async def test_a_deadline_chat_message_is_not_mistaken_for_an_answer_when_nothing_waits(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("friday 5pm"), test_session)
    assert res["status"] == "ignored"
    assert "didn't spot an assignment" in sent_to(mock_gateway_client, ADMIN)[0]


# ---- anyone in the group: saved, reminder prepared, held until approved ------------------------------------------

@pytest.mark.asyncio
async def test_group_submission_is_saved_with_a_prepared_reminder_that_waits_for_approval(chirp, test_engine, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(
        msg("Assignment for CSC 301: write a stack in C. Due tomorrow 5pm", sender=STUDENT, group=True), test_session)
    assert res["status"] == "queued_for_review"

    card = sent_to(mock_gateway_client, ADMIN)
    assert len(card) == 1, "one card per admin"
    assert "Tomorrow, 5:00 PM" in card[0] and "Reminder is prepared" in card[0] and f"Ref: `{res['short_code']}`" in card[0]
    assert not sent_to(mock_gateway_client, GROUP) and not sent_to(mock_gateway_client, STUDENT)

    reminder = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == res["assignment_id"],
        ScheduledNotification.notification_type == NotificationType.REMINDER_24H))).scalar_one()
    assert reminder.status == NotificationStatus.PENDING

    # The reminder comes due before anyone approves: it must stay unsent.
    reminder.scheduled_for = datetime.now(timezone.utc) - timedelta(minutes=1)
    await test_session.commit()
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    scheduler = SchedulerService(
        notification_service=NotificationService(gateway_client=mock_gateway_client), session_maker=factory)
    await scheduler.tick()
    assert not sent_to(mock_gateway_client, GROUP)
    await test_session.refresh(reminder)
    assert reminder.status == NotificationStatus.PENDING

    # Approve with a plain "yes": now it is published and the reminder is live.
    mock_gateway_client.send_text.reset_mock()
    ok = await chirp.handle_incoming_message(msg("yes"), test_session)
    assert ok["status"] == "quick_approved"
    assert len(sent_to(mock_gateway_client, GROUP)) == 1
    assert "Published" in sent_to(mock_gateway_client, ADMIN)[0]


@pytest.mark.asyncio
async def test_rejected_group_submission_never_reminds(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("Assignment CSC 301 due tomorrow", sender=STUDENT, group=True), test_session)
    await chirp.handle_incoming_message(msg("no"), test_session)
    (assignment,) = await assignments(test_session)
    assert assignment.status == AssignmentStatus.REJECTED
    waiting = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == res["assignment_id"], ScheduledNotification.status == NotificationStatus.PENDING))).scalars().all()
    assert waiting == []


@pytest.mark.asyncio
async def test_group_submission_without_deadline_asks_the_admin_and_keeps_waiting_for_a_yes(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("Assignment CSC 301: stacks", sender=STUDENT, group=True), test_session)
    card = sent_to(mock_gateway_client, ADMIN)[0]
    assert "not stated" in card and "Reply with the deadline" in card

    mock_gateway_client.send_text.reset_mock()
    ans = await chirp.handle_incoming_message(msg("tomorrow 9am"), test_session)
    assert ans["status"] == "deadline_set"
    assert "Reply *yes* to publish" in sent_to(mock_gateway_client, ADMIN)[0]
    (assignment,) = await assignments(test_session)
    assert assignment.status == AssignmentStatus.PENDING_REVIEW and assignment.deadline_at is not None
    assert not sent_to(mock_gateway_client, GROUP)


@pytest.mark.asyncio
async def test_yes_is_not_guessed_when_several_assignments_wait(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("Assignment CSC 301 due tomorrow", sender=STUDENT, group=True), test_session)
    await chirp.handle_incoming_message(msg("Assignment MTH 201 due friday", sender="2348077777777@s.whatsapp.net", group=True), test_session)
    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("yes"), test_session)
    assert res["status"] == "ambiguous_quick_reply"
    assert not sent_to(mock_gateway_client, GROUP)


# ---- no AI: still useful ------------------------------------------------------------------------------------------

def test_fallback_reads_course_title_and_deadline_without_ai():
    info = heuristic_extract("SEN 301 Problem Statement. Submission today", DeadlineService())
    assert info.course_code == "SEN 301" and info.assignment_title.startswith("Problem Statement")
    assert info.deadline_iso and not info.deadline_clarification_needed
    unknown = heuristic_extract("please check the board", DeadlineService())
    assert unknown.course_code == "UNKNOWN" and unknown.deadline_clarification_needed


@pytest.mark.parametrize("text,expected", [
    ("today", "Today, 11:59 PM"), ("tonight", "Today, 11:59 PM"), ("tomorrow 9am", "Tomorrow, 9:00 AM"),
    ("submit by friday at 3pm", "Friday, 3:00 PM"), ("midnight tomorrow", "Tomorrow, 11:59 PM"),
])
def test_deadline_phrases(text, expected):
    service = DeadlineService()
    when, unsure = service.parse_deadline(text)
    assert not unsure and service.format_deadline_friendly(when) == expected


@pytest.mark.parametrize("text", ["soon", "by 5pm", "", "whenever", "next week"])
def test_vague_deadlines_are_flagged_for_a_question(text):
    assert DeadlineService().parse_deadline(text) == (None, True)


# ---- changes in chat to an assignment the class hasn't been told about ----------------------------------------

@pytest.mark.asyncio
async def test_deadline_change_for_an_unapproved_assignment_is_not_announced_to_the_class(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("Assignment CSC 301 due tomorrow", sender=STUDENT, group=True), test_session)
    mock_gateway_client.send_text.reset_mock()
    await chirp.handle_incoming_message(
        msg("CSC 301 deadline moved to friday", sender="2348077777777@s.whatsapp.net", group=True), test_session)
    assert not sent_to(mock_gateway_client, GROUP)
    (assignment,) = await assignments(test_session)
    assert assignment.status == AssignmentStatus.PENDING_REVIEW
    live = (await test_session.execute(select(ScheduledNotification).where(
        ScheduledNotification.assignment_id == assignment.id,
        ScheduledNotification.notification_type == NotificationType.REMINDER_24H,
        ScheduledNotification.status == NotificationStatus.PENDING))).scalars().all()
    assert len(live) == 1


@pytest.mark.asyncio
async def test_cancelling_an_unapproved_assignment_stays_quiet(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("Assignment CSC 301 due tomorrow", sender=STUDENT, group=True), test_session)
    mock_gateway_client.send_text.reset_mock()
    await chirp.handle_incoming_message(
        msg("CSC 301 assignment is cancelled", sender="2348077777777@s.whatsapp.net", group=True), test_session)
    assert not sent_to(mock_gateway_client, GROUP)
    (assignment,) = await assignments(test_session)
    assert assignment.status == AssignmentStatus.CANCELLED


# ---- replying to a specific card ----------------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_replying_to_a_card_acts_on_that_assignment_even_when_several_wait(chirp, test_session, mock_gateway_client):
    from backend.app.schemas.webhook import QuotedMessageInfo

    first = await chirp.handle_incoming_message(msg("Assignment CSC 301 due tomorrow", sender=STUDENT, group=True), test_session)
    second = await chirp.handle_incoming_message(
        msg("Assignment MTH 201 due friday", sender="2348077777777@s.whatsapp.net", group=True), test_session)
    card = next(t for t in sent_to(mock_gateway_client, ADMIN) if second["short_code"] in t)
    mock_gateway_client.send_text.reset_mock()

    quoted = QuotedMessageInfo(messageId="card-1", senderJid="bot@s.whatsapp.net", text=card)
    res = await chirp.handle_incoming_message(msg("no", quoted=quoted), test_session)
    assert res["status"] == "quick_rejected" and res["assignment_id"] == second["assignment_id"]

    by_code = {a.short_code: a.status for a in await assignments(test_session)}
    assert by_code[second["short_code"]] == AssignmentStatus.REJECTED
    assert by_code[first["short_code"]] == AssignmentStatus.PENDING_REVIEW


@pytest.mark.asyncio
async def test_follow_up_after_the_card_went_out_tells_the_admins_briefly(chirp, test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "REPLY_DEBOUNCE_SECONDS", 0.01)
    await chirp.handle_incoming_message(msg("Assignment CSC 301: stacks", sender=STUDENT, group=True), test_session)
    (existing,) = await assignments(test_session)
    existing.created_at = datetime.now(timezone.utc) - timedelta(seconds=30)  # the card went out a while ago
    await test_session.commit()
    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("CSC 301 submission is tomorrow 9am", sender=STUDENT, group=True), test_session)
    assert res["status"] == "merged_followup"
    notice = sent_to(mock_gateway_client, ADMIN)
    assert len(notice) == 1 and "Deadline set" in notice[0] and "Tomorrow, 9:00 AM" in notice[0]
    assert not sent_to(mock_gateway_client, GROUP)


# ---- questions are never assignments ------------------------------------------------------------------------------

@pytest.fixture
def ai_down(chirp):
    from backend.app.core.exceptions import AIExtractionException
    broken = AsyncMock()
    broken.detect_assignment_intent.side_effect = AIExtractionException("All configured AI providers failed")
    broken.extract.side_effect = AIExtractionException("All configured AI providers failed")
    chirp.detection_service = broken
    chirp.extraction_service = broken
    return chirp


@pytest.mark.asyncio
async def test_admin_asking_if_there_is_an_assignment_gets_an_answer_even_when_the_ai_is_down(ai_down, test_session, mock_gateway_client):
    res = await ai_down.handle_incoming_message(msg("Thank you. Do we have assignment to submit?"), test_session)
    assert res["status"] == "student_query_answered"
    reply = sent_to(mock_gateway_client, ADMIN)
    assert len(reply) == 1 and "Unparsed" not in reply[0] and "MANUAL_REVIEW" not in reply[0]
    assert await assignments(test_session) == []


@pytest.mark.asyncio
async def test_a_question_in_the_group_is_not_saved_when_the_ai_is_down(ai_down, test_session, mock_gateway_client):
    res = await ai_down.handle_incoming_message(
        msg("Is there any assignment to submit today?", sender=STUDENT, group=True), test_session)
    assert res["status"] in {"ignored", "student_query_answered"}
    assert await assignments(test_session) == []
    assert not sent_to(mock_gateway_client, ADMIN)


@pytest.mark.asyncio
async def test_a_real_announcement_still_works_when_the_ai_is_down(ai_down, test_session, mock_gateway_client):
    res = await ai_down.handle_incoming_message(
        msg("Assignment: CSC 301 write a stack in C. Submit tomorrow 5pm", sender=STUDENT, group=True), test_session)
    assert res["status"] == "queued_for_review" and res["course"] == "CSC 301"
    card = sent_to(mock_gateway_client, ADMIN)
    assert len(card) == 1 and "Tomorrow, 5:00 PM" in card[0] and "Unparsed" not in card[0]


# ---- no tokens for chatter --------------------------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_chatter_without_assignment_cues_never_calls_the_ai(chirp, test_session):
    spy = AsyncMock()
    chirp.detection_service = spy
    for text in ["lol see you guys", "who has a charger", "thanks everyone", "😂😂😂", "good morning class"]:
        res = await chirp.handle_incoming_message(msg(text, sender=STUDENT, group=True), test_session)
        assert res["status"] == "ignored"
    spy.detect_assignment_intent.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize("text", [
    "CSC 301 stack thing, check the portal", "Prof said we should submit the write up", "deadline moved to friday",
    "Lecturer wants the report by 5pm", "Attach the diagrams and send it before Monday",
])
async def test_messages_with_a_cue_still_reach_the_ai(chirp, test_session, text):
    from backend.app.schemas.assignment import AssignmentClassification
    spy = AsyncMock()
    spy.detect_assignment_intent.return_value = AssignmentClassification(
        is_assignment_candidate=False, classification_type="ordinary_conversation", confidence=0.9)
    chirp.detection_service = spy
    await chirp.handle_incoming_message(msg(text, sender=STUDENT, group=True), test_session)
    spy.detect_assignment_intent.assert_awaited_once()


@pytest.mark.asyncio
async def test_admin_can_rename_a_waiting_card_and_set_its_deadline_in_one_sentence(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("SEN 301 practical group 14"), test_session)
    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("Rename it to SEN301 practical workbook submission, tomorrow"), test_session)
    assert res["status"] == "edited"
    (assignment,) = await assignments(test_session)
    assert assignment.title == "SEN301 practical workbook submission"
    assert assignment.deadline_at is not None and not assignment.deadline_clarification_needed
    assert "Renamed" in sent_to(mock_gateway_client, ADMIN)[0]



@pytest.mark.asyncio
async def test_reject_all_command_clears_every_waiting_card(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("SEN 301 assignment questions."), test_session)
    await chirp.handle_incoming_message(msg("CSC 301 practical questions."), test_session)
    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("/reject all"), test_session)
    assert res["status"] == "command_handled"
    assert "Rejected 2" in sent_to(mock_gateway_client, ADMIN)[0]
    assert {a.status for a in await assignments(test_session)} == {AssignmentStatus.REJECTED}


@pytest.mark.asyncio
async def test_plain_reject_all_clears_waiting_cards(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg("SEN 301 assignment questions."), test_session)
    await chirp.handle_incoming_message(msg("CSC 301 practical questions."), test_session)
    res = await chirp.handle_incoming_message(msg("Reject all"), test_session)
    assert res["status"] == "quick_rejected_all"
    assert {a.status for a in await assignments(test_session)} == {AssignmentStatus.REJECTED}


# ---- which course? ------------------------------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_admin_is_asked_which_course_then_the_code_publishes_it(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("Submit the assignment friday 5pm"), test_session)
    assert res["status"] == "awaiting_course"
    asked = sent_to(mock_gateway_client, ADMIN)
    assert len(asked) == 1 and "Which course" in asked[0] and res["short_code"] in asked[0]
    assert not sent_to(mock_gateway_client, GROUP), "nothing reaches the class before the course is known"

    mock_gateway_client.send_text.reset_mock()
    done = await chirp.handle_incoming_message(msg("csc301"), test_session)
    assert done["status"] == "published_for_admin"
    (assignment,) = await assignments(test_session)
    assert assignment.course_code == "CSC 301" and assignment.status == AssignmentStatus.PUBLISHED


@pytest.mark.asyncio
async def test_a_groups_only_course_is_used_without_asking(chirp, test_session, mock_gateway_client):
    from backend.app.models.admin_resource import AdminResource
    test_session.add(AdminResource(kind="classes", name="CSC 301", status="active",
                                   data={"course_code": "CSC 301", "group_jid": GROUP}))
    await test_session.commit()
    res = await chirp.handle_incoming_message(msg("Submit the assignment friday 5pm", sender=STUDENT, group=True), test_session)
    assert res["course"] == "CSC 301" and not res["course_hint"]


@pytest.mark.asyncio
async def test_a_doubtful_guess_is_suggested_on_the_card_not_saved(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg("Submit the assignment friday 5pm", sender=STUDENT, group=True), test_session)
    assert res["course"] == "UNKNOWN"
    cards = sent_to(mock_gateway_client, ADMIN)
    assert cards and "Course:" in cards[0] and "not stated" in cards[0]


# ---- one message, several courses --------------------------------------------------------------------------------

TWO_COURSES = ("CSC 301 assignment: solve week 1-3 questions, submit on Thursday. "
               "ICT 305 assignment: finish the workbook tasks 1-4 and submit.")


@pytest.mark.asyncio
async def test_admin_private_message_about_two_courses_becomes_two_assignments_and_one_reply(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg(TWO_COURSES), test_session)
    assert res["status"] == "split_for_admin"
    found = {a.course_code: a for a in await assignments(test_session)}
    assert set(found) == {"CSC 301", "ICT 305"}
    assert "week 1-3" in found["CSC 301"].description and "workbook" not in found["CSC 301"].description
    assert "workbook" in found["ICT 305"].description
    replies = sent_to(mock_gateway_client, ADMIN)
    assert len(replies) == 1 and "covered 2 courses" in replies[0]
    # the piece with a stated deadline is published, the other one waits for a date
    assert found["CSC 301"].status == AssignmentStatus.PUBLISHED
    assert found["ICT 305"].status == AssignmentStatus.PENDING_REVIEW
    assert found["ICT 305"].short_code in replies[0]


@pytest.mark.asyncio
async def test_a_deadline_with_a_code_finishes_the_right_piece(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg(TWO_COURSES), test_session)
    waiting = [a for a in await assignments(test_session) if a.status == AssignmentStatus.PENDING_REVIEW]
    code = waiting[0].short_code
    res = await chirp.handle_incoming_message(msg(f"friday 5pm {code}"), test_session)
    assert res["status"] == "published_for_admin"
    assert {a.status for a in await assignments(test_session)} == {AssignmentStatus.PUBLISHED}


@pytest.mark.asyncio
async def test_students_two_course_message_gives_admins_one_card_per_course(chirp, test_session, mock_gateway_client):
    res = await chirp.handle_incoming_message(msg(TWO_COURSES, sender=STUDENT, group=True), test_session)
    assert res["status"] == "split_queued_for_review"
    cards = sent_to(mock_gateway_client, ADMIN)
    assert len(cards) == 2 and any("CSC 301" in c for c in cards) and any("ICT 305" in c for c in cards)
    assert not sent_to(mock_gateway_client, GROUP)


@pytest.mark.asyncio
async def test_yes_all_publishes_only_the_ready_cards(chirp, test_session, mock_gateway_client):
    await chirp.handle_incoming_message(msg(TWO_COURSES, sender=STUDENT, group=True), test_session)
    mock_gateway_client.send_text.reset_mock()
    res = await chirp.handle_incoming_message(msg("yes all"), test_session)
    assert res["status"] == "quick_approved_all"
    by_course = {a.course_code: a.status for a in await assignments(test_session)}
    assert by_course["CSC 301"] == AssignmentStatus.PUBLISHED and by_course["ICT 305"] == AssignmentStatus.PENDING_REVIEW
    assert "still need" in sent_to(mock_gateway_client, ADMIN)[-1]


@pytest.mark.asyncio
async def test_every_piece_links_to_the_real_message_and_a_redelivery_is_skipped(chirp, test_session, mock_gateway_client):
    from backend.app.models.source import AssignmentSource
    first = msg(TWO_COURSES)
    await chirp.handle_incoming_message(first, test_session)
    test_session.expire_all()
    rows = (await test_session.execute(select(AssignmentSource).where(AssignmentSource.message_id == first.messageId))).scalars().all()
    assert len(rows) == 2 and len({r.assignment_id for r in rows}) == 2
    mock_gateway_client.send_text.reset_mock()
    again = await chirp.handle_incoming_message(first, test_session)
    assert again == {"status": "skipped", "reason": "already_processed"}
    assert not mock_gateway_client.send_text.called


@pytest.mark.asyncio
async def test_a_shared_deadline_sentence_gives_every_piece_its_date(chirp, test_session, mock_gateway_client):
    text = ("CSC 301 assignment week 1-3 to be submitted. ICT 305 assignment workbook tasks 1-4 to be submitted. "
            "Both due tomorrow.")
    res = await chirp.handle_incoming_message(msg(text), test_session)
    assert res["status"] == "split_for_admin"
    found = await assignments(test_session)
    assert len(found) == 2 and all(a.deadline_at is not None for a in found)
    assert {a.status for a in found} == {AssignmentStatus.PUBLISHED}
    assert len(sent_to(mock_gateway_client, ADMIN)) == 1
