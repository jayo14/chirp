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


# ---- funding ----------------------------------------------------------------------------------------------------

import hashlib, hmac, json  # noqa: E402
from backend.app.models.funding_request import FundingRequest  # noqa: E402
from backend.app.services import funding_service  # noqa: E402


@pytest.fixture
def paystack(monkeypatch):
    monkeypatch.setattr(settings, "PAYSTACK_SECRET_KEY", "sk_test_not_real")
    monkeypatch.setattr(settings, "PAYSTACK_PAYER_EMAIL_DOMAIN", "pay.example.org")

    async def link(student, reference, amount_minor):
        return f"https://checkout.example/{reference}"
    monkeypatch.setattr(funding_service, "create_link", link)


def charge(reference, amount, status="success", currency="NGN"):
    return json.dumps({"event": "charge.success", "data": {"reference": reference, "amount": amount,
                                                           "currency": currency, "status": status}}).encode()


@pytest.mark.asyncio
async def test_fund_gives_a_link_and_the_signed_payment_credits_once(test_session, mock_gateway_client, paystack):
    chirp = chirp_with(mock_gateway_client)
    assert await send(chirp, test_session, "/fund 2000", sender=STUDENT) == "fund_link_sent"
    row = (await test_session.execute(select(FundingRequest))).scalar_one()
    assert row.reference in sent_to(mock_gateway_client, STUDENT)[-1]
    assert await wallet_service.balance(test_session, KEY) == 0  # a link is not money

    body = charge(row.reference, 200_000)
    assert await funding_service.process_webhook(test_session, mock_gateway_client, body) == "credited"
    assert await funding_service.process_webhook(test_session, mock_gateway_client, body) == "already_credited"
    assert await wallet_service.balance(test_session, KEY) == 200_000


@pytest.mark.asyncio
@pytest.mark.parametrize("amount,status,currency", [(100_000, "success", "NGN"), (200_000, "failed", "NGN"), (200_000, "success", "USD")])
async def test_a_payment_that_does_not_match_is_not_credited(test_session, mock_gateway_client, paystack, amount, status, currency):
    await send(chirp_with(mock_gateway_client), test_session, "/fund 2000", sender=STUDENT)
    row = (await test_session.execute(select(FundingRequest))).scalar_one()
    result = await funding_service.process_webhook(test_session, mock_gateway_client, charge(row.reference, amount, status, currency))
    assert result == "mismatch" and await wallet_service.balance(test_session, KEY) == 0


@pytest.mark.asyncio
async def test_unknown_reference_and_bad_amounts(test_session, mock_gateway_client, paystack):
    assert await funding_service.process_webhook(test_session, mock_gateway_client, charge("nope", 100)) == "unknown_reference"
    chirp = chirp_with(mock_gateway_client)
    assert await send(chirp, test_session, "/fund 5", sender=STUDENT) == "fund_needs_amount"
    assert await send(chirp, test_session, "/fund", sender=STUDENT) == "fund_needs_amount"


@pytest.mark.asyncio
async def test_fund_is_off_without_a_key(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "PAYSTACK_SECRET_KEY", None)
    assert await send(chirp_with(mock_gateway_client), test_session, "/fund 2000", sender=STUDENT) == "fund_unavailable"


def test_only_a_correct_signature_counts(paystack):
    body = charge("x", 1)
    good = hmac.new(b"sk_test_not_real", body, hashlib.sha512).hexdigest()
    assert funding_service.signature_ok(body, good)
    assert not funding_service.signature_ok(body, "0" * 128) and not funding_service.signature_ok(body, None)
    assert not funding_service.signature_ok(body + b" ", good)


@pytest.mark.asyncio
async def test_the_paystack_route_checks_the_signature(test_session, mock_gateway_client, paystack):
    from httpx import ASGITransport, AsyncClient
    from backend.app.core.database import get_db
    from backend.app.main import app

    await send(chirp_with(mock_gateway_client), test_session, "/fund 1000", sender=STUDENT)
    row = (await test_session.execute(select(FundingRequest))).scalar_one()
    body = charge(row.reference, 100_000)

    async def override_db():
        yield test_session
    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            bad = await client.post("/api/v1/webhook/paystack", content=body, headers={"x-paystack-signature": "0" * 128})
            assert bad.status_code == 401 and await wallet_service.balance(test_session, KEY) == 0
            good = hmac.new(b"sk_test_not_real", body, hashlib.sha512).hexdigest()
            ok = await client.post("/api/v1/webhook/paystack", content=body, headers={"x-paystack-signature": good})
            assert ok.status_code == 200 and ok.json()["result"] == "credited"
    finally:
        app.dependency_overrides.pop(get_db, None)
