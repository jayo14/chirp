"""Paid drafts come out of the student's wallet; group changes wait for an admin."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.change_request import ChangeRequest
from backend.app.models.wallet import WalletEntry
from backend.app.services import change_requests, wallet_service
from backend.app.services.drafting.draft_service import DraftService
from backend.app.services.orchestrator import WhatsAppOrchestrator
from backend.app.core.config import settings
from backend.tests.test_assignment_drafts import Writer, make, members  # noqa: F401  (members is a fixture)
from backend.tests.test_chat_experience import ADMIN, STUDENT, msg, sent_to

KEY = wallet_service.student_key(STUDENT)


def chirp_with(gateway, writer=None):
    return WhatsAppOrchestrator(gateway_client=gateway, draft_service=DraftService(writer or Writer()))


async def send(chirp, session, text, **kw):
    return (await chirp.handle_incoming_message(msg(text, **kw), session))["status"]


@pytest.mark.asyncio
async def test_paid_draft_is_quoted_then_charged_once(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "DRAFT_BASE_PRICE", 500)
    monkeypatch.setattr(settings, "DRAFT_QUESTION_PRICE", 100)
    assignment = await make(test_session)
    writer = Writer()
    chirp = chirp_with(mock_gateway_client, writer)

    assert await send(chirp, test_session, "/draft CSC 301", sender=STUDENT) == "draft_needs_funds"
    test_session.add(WalletEntry(student=KEY, kind="topup", amount_minor=100_000, reference="topup:t1", created_by="admin"))
    await test_session.commit()
    assert await send(chirp, test_session, "/draft CSC 301", sender=STUDENT) == "draft_quoted"
    assert writer.calls == 0
    assert await send(chirp, test_session, f"/draft {assignment.short_code} yes", sender=STUDENT) == "draft_sent"
    assert await send(chirp, test_session, "/draft CSC 301", sender=STUDENT) == "draft_sent"  # already paid
    assert await wallet_service.balance(test_session, KEY) == 40_000
    assert await send(chirp, test_session, "/wallet", sender=STUDENT) == "wallet_shown"
    assert "₦400" in sent_to(mock_gateway_client, STUDENT)[-1]


@pytest.mark.asyncio
async def test_no_charge_when_the_draft_fails(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "DRAFT_BASE_PRICE", 500)
    await make(test_session)
    test_session.add(WalletEntry(student=KEY, kind="topup", amount_minor=100_000, reference="topup:t2", created_by="admin"))
    await test_session.commit()
    chirp = chirp_with(mock_gateway_client, Writer(fail=True))
    assert await send(chirp, test_session, "/draft CSC 301 yes", sender=STUDENT) == "draft_failed"
    assert await wallet_service.balance(test_session, KEY) == 100_000


@pytest.mark.asyncio
async def test_a_deadline_close_by_costs_more(test_session, monkeypatch):
    monkeypatch.setattr(settings, "DRAFT_BASE_PRICE", 1000)
    monkeypatch.setattr(settings, "DRAFT_RUSH_PERCENT", 50)
    assignment = await make(test_session)
    assignment.deadline_at = datetime.now(timezone.utc) + timedelta(days=5)
    assert await wallet_service.price(test_session, assignment) == 100_000
    assignment.deadline_at = datetime.now(timezone.utc) + timedelta(hours=3)
    assert await wallet_service.price(test_session, assignment) == 150_000


@pytest.mark.asyncio
@pytest.mark.parametrize("said,status", [
    ("CSC 301 has been cancelled", AssignmentStatus.CANCELLED),
    ("CSC 301 assignment has been submitted", AssignmentStatus.COMPLETED),
])
async def test_a_classmates_word_waits_for_an_admin(test_session, mock_gateway_client, said, status):
    assignment = await make(test_session)
    chirp = chirp_with(mock_gateway_client)
    assert await send(chirp, test_session, said, sender=STUDENT, group=True) == "change_awaiting_admin"
    await test_session.refresh(assignment)
    assert assignment.status == AssignmentStatus.PUBLISHED
    assert f"confirm {assignment.short_code}" in sent_to(mock_gateway_client, ADMIN)[-1]

    assert await send(chirp, test_session, f"confirm {assignment.short_code}", sender=ADMIN) == "change_decided"
    await test_session.refresh(assignment)
    assert assignment.status == status


@pytest.mark.asyncio
async def test_a_dismissed_change_does_nothing(test_session, mock_gateway_client):
    assignment = await make(test_session)
    chirp = chirp_with(mock_gateway_client)
    await send(chirp, test_session, "CSC 301 has been cancelled", sender=STUDENT, group=True)
    await send(chirp, test_session, f"dismiss {assignment.short_code}", sender=ADMIN)
    await test_session.refresh(assignment)
    assert assignment.status == AssignmentStatus.PUBLISHED
    assert (await test_session.execute(select(ChangeRequest.status))).scalar_one() == "dismissed"


@pytest.mark.parametrize("text", ["has it been submitted?", "it has not been submitted", "when it has been submitted, tell me",
                                  "I submitted mine"])
def test_not_a_class_submission(text):
    assert not change_requests.says_submitted(text)


# ---- printing ---------------------------------------------------------------------------------------------------

from backend.app.models.print_request import PrintRequest  # noqa: E402
from backend.app.services import printing_service  # noqa: E402


def pdf_message(caption, sender=STUDENT, message_id="print-1"):
    import base64
    from backend.app.schemas.webhook import IncomingMediaInfo
    payload = msg(caption, sender=sender)
    payload.messageId = message_id
    payload.text, payload.caption = None, caption
    payload.media = IncomingMediaInfo(fileName="essay.pdf", mimeType="application/pdf",
                                      dataBase64=base64.b64encode(b"%PDF-1.4 not really").decode())
    return payload


@pytest.mark.asyncio
async def test_print_is_quoted_paid_and_followed_to_delivery(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "PRINT_BASE_PRICE", 100)
    monkeypatch.setattr(settings, "PRINT_COPY_PRICE", 50)
    chirp = chirp_with(mock_gateway_client)
    out = await chirp.handle_incoming_message(pdf_message("/print 2 copies"), test_session)
    assert out["status"] == "print_quoted"
    row = (await test_session.execute(select(PrintRequest))).scalar_one()
    assert row.copies == 2 and row.price_minor == 20_000 and row.status == "quoted"

    assert await send(chirp, test_session, "/print yes", sender=STUDENT) == "print_needs_funds"
    test_session.add(WalletEntry(student=KEY, kind="topup", amount_minor=50_000, reference="topup:p1", created_by="admin"))
    await test_session.commit()
    assert await send(chirp, test_session, "/print yes", sender=STUDENT) == "print_paid"
    await test_session.refresh(row)
    assert row.status == "paid" and await wallet_service.balance(test_session, KEY) == 30_000
    assert row.code in sent_to(mock_gateway_client, ADMIN)[-1]

    await printing_service.set_status(test_session, mock_gateway_client, row, "ready")
    assert "ready" in sent_to(mock_gateway_client, STUDENT)[-1]
    with pytest.raises(ValueError):
        await printing_service.set_status(test_session, mock_gateway_client, row, "printing")


@pytest.mark.asyncio
async def test_cancelling_a_paid_print_refunds_it(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "PRINT_BASE_PRICE", 200)
    chirp = chirp_with(mock_gateway_client)
    test_session.add(WalletEntry(student=KEY, kind="topup", amount_minor=50_000, reference="topup:p2", created_by="admin"))
    await test_session.commit()
    await chirp.handle_incoming_message(pdf_message("/print"), test_session)
    await send(chirp, test_session, "/print yes", sender=STUDENT)
    row = (await test_session.execute(select(PrintRequest))).scalar_one()
    await printing_service.set_status(test_session, mock_gateway_client, row, "cancelled")
    await test_session.commit()
    assert await wallet_service.balance(test_session, KEY) == 50_000
