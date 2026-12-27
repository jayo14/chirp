"""Adding money to a wallet by card or bank transfer through Paystack.

A student sends `/fund 2000`; Chirp replies with a Paystack link. When Paystack tells us the payment succeeded
(a signed webhook), the wallet is credited once. Chirp never sees card details, and nothing is credited on the
student's say-so. Without PAYSTACK_SECRET_KEY the feature is off and admins credit wallets by hand.
"""
import hashlib
import hmac
import json
import logging
import re
import secrets
from typing import Optional

import httpx
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.funding_request import FundingRequest
from backend.app.models.wallet import WalletEntry
from backend.app.services import wallet_service as wallet

logger = logging.getLogger(__name__)
COMMAND = re.compile(r"^\s*/(?:fund|topup|top-up|deposit)\b\s*(.*)$", re.I)
API = "https://api.paystack.co"


def enabled() -> bool:
    return bool(settings.PAYSTACK_SECRET_KEY and settings.PAYSTACK_PAYER_EMAIL_DOMAIN)


def is_command(text: str) -> bool:
    return bool(COMMAND.match(text or ""))


def signature_ok(body: bytes, header: Optional[str]) -> bool:
    if not settings.PAYSTACK_SECRET_KEY or not header:
        return False
    expected = hmac.new(settings.PAYSTACK_SECRET_KEY.encode(), body, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected, header.strip().lower())


async def create_link(student: str, reference: str, amount_minor: int) -> str:
    """Ask Paystack for a checkout link. Raises on any failure."""
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.post(
            f"{API}/transaction/initialize",
            headers={"Authorization": f"Bearer {settings.PAYSTACK_SECRET_KEY}"},
            json={"email": f"{re.sub(r'\D', '', student) or 'student'}@{settings.PAYSTACK_PAYER_EMAIL_DOMAIN}",
                  "amount": amount_minor, "currency": "NGN", "reference": reference,
                  "metadata": {"purpose": "chirp-wallet"}})
    res.raise_for_status()
    return res.json()["data"]["authorization_url"]


async def handle_command(session: AsyncSession, gateway, payload) -> str:
    chat, student = payload.chatJid, wallet.student_key(payload.senderJid)

    async def say(text: str) -> None:
        await gateway.send_text(to=chat, text=text, quoted_message_id=payload.messageId)

    if not enabled():
        await say(f"Online payment isn't switched on yet.\n\n*To add money:* {wallet.funding_instructions()}")
        return "fund_unavailable"
    digits = re.sub(r"[^\d]", "", (COMMAND.match(payload.full_text).group(1) or "").split(".")[0])
    low, high = settings.FUND_MIN_NAIRA, settings.FUND_MAX_NAIRA
    if not digits or not (low <= int(digits) <= high):
        await say(f"How much? Send e.g. */fund 2000* (between {wallet.naira(low * 100)} and {wallet.naira(high * 100)}).")
        return "fund_needs_amount"
    amount = int(digits) * 100
    reference = "chirp_" + secrets.token_hex(10)
    try:
        link = await create_link(student, reference, amount)
    except Exception as exc:
        logger.error("Could not start a payment (%s)", type(exc).__name__)
        await say("I couldn't create a payment link just now. Please try again in a few minutes.")
        return "fund_failed"
    session.add(FundingRequest(reference=reference, student=student, chat_jid=chat, amount_minor=amount))
    await session.commit()
    await say(f"💳 Pay *{wallet.naira(amount)}* here:\n{link}\n\nYour wallet is topped up as soon as the payment goes through. "
              "I'll message you. Only pay through this link.")
    return "fund_link_sent"


async def process_webhook(session: AsyncSession, gateway, body: bytes) -> str:
    """A Paystack event, already signature-checked. Credits the wallet once for a matching successful payment."""
    try:
        event = json.loads(body)
        if event.get("event") != "charge.success":
            return "ignored"
        data = event["data"]
        reference, paid, currency = data["reference"], int(data["amount"]), data.get("currency")
    except (ValueError, KeyError, TypeError):
        return "ignored"
    row = (await session.execute(select(FundingRequest).where(FundingRequest.reference == reference))).scalar_one_or_none()
    if row is None:
        return "unknown_reference"
    if row.status == "paid":
        return "already_credited"
    if data.get("status") != "success" or currency != "NGN" or paid != row.amount_minor:
        logger.warning("Payment %s does not match what was asked for; not credited", reference)
        return "mismatch"
    session.add(WalletEntry(student=row.student, kind="topup", amount_minor=paid, reference=f"topup:paystack:{reference}",
                            note="Paystack payment", created_by="paystack"))
    row.status = "paid"
    try:
        await session.commit()
    except IntegrityError:  # the same event arrived twice at once
        await session.rollback()
        return "already_credited"
    try:
        await gateway.send_text(to=row.chat_jid, text=f"✅ {wallet.naira(paid)} added. Your wallet: "
                                f"*{wallet.naira(await wallet.balance(session, row.student))}*.")
    except Exception as exc:
        logger.warning("Could not tell the student about their payment (%s)", type(exc).__name__)
    return "credited"
