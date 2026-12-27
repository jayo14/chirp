"""Students send a finished document to Chirp; a partner prints it and hands it over. The wallet pays for it.

`/print` (with the file attached) quotes a price, `/print yes` pays, and the student is told as it moves along.
"""
import io
import logging
import math
import re
import secrets
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.integrations.storage.factory import get_storage_provider
from backend.app.models.print_request import PrintRequest
from backend.app.models.wallet import WalletEntry
from backend.app.services import runtime_settings, wallet_service as wallet

logger = logging.getLogger(__name__)

COMMAND = re.compile(r"^\s*/print\b(.*)$", re.I | re.S)
STATUSES = ("quoted", "paid", "printing", "ready", "delivered", "cancelled")
NEXT = {"paid": ("printing", "ready", "delivered", "cancelled"), "printing": ("ready", "delivered", "cancelled"),
        "ready": ("delivered", "cancelled"), "delivered": (), "cancelled": (), "quoted": ("cancelled",)}
MESSAGES = {
    "printing": "🖨️ Your print *{code}* ({name}) is being printed.",
    "ready": "✅ Your print *{code}* ({name}) is ready for pick-up or delivery.",
    "delivered": "📬 Your print *{code}* ({name}) has been handed over. Good luck with the submission!",
    "cancelled": "Your print *{code}* ({name}) was cancelled.{refund}",
}


def is_command(text: str) -> bool:
    return bool(COMMAND.match(text or ""))


def count_pages(data: bytes, mime: str, name: str) -> Optional[int]:
    if "pdf" in (mime or "").lower() or name.lower().endswith(".pdf"):
        try:
            from pypdf import PdfReader
            return len(PdfReader(io.BytesIO(data)).pages)
        except Exception:
            return None
    return None


async def price(session: AsyncSession, pages: Optional[int], copies: int) -> int:
    get = runtime_settings.get
    per_copy = await get(session, "PRINT_COPY_PRICE") + await get(session, "PRINT_PAGE_PRICE") * (pages or 1)
    return (await get(session, "PRINT_BASE_PRICE") + per_copy * copies) * 100


async def _latest(session: AsyncSession, student: str, status: str) -> Optional[PrintRequest]:
    rows = await session.execute(select(PrintRequest).where(PrintRequest.student == student, PrintRequest.status == status)
                                 .order_by(PrintRequest.created_at.desc()).limit(1))
    return rows.scalar_one_or_none()


async def notify_admins(gateway, session, request: PrintRequest) -> None:
    from backend.app.repositories.admin_repo import AdminRepository
    admins = await AdminRepository(session).get_all_active_admin_jids(settings.admin_jid_list)
    text = (f"🖨️ *New print request {request.code}*\n{request.file_name} · {request.copies} "
            f"{'copy' if request.copies == 1 else 'copies'} · from {request.student}\nOpen it on the ChirpPartner page.")
    for jid in admins:
        try:
            await gateway.send_text(to=jid, text=text)
        except Exception as exc:
            logger.warning("Could not tell admin about print %s (%s)", request.code, type(exc).__name__)


async def handle(session: AsyncSession, gateway, payload, media) -> str:
    """The student's `/print` message. `media` is the saved file (or None when they only typed text)."""
    student = wallet.student_key(payload.senderJid)
    chat = payload.chatJid
    args = (COMMAND.match(payload.full_text).group(1) or "").strip().lower()

    async def say(text: str) -> None:
        await gateway.send_text(to=chat, text=text, quoted_message_id=payload.messageId)

    if args.startswith("yes") or args.startswith("confirm"):
        request = await _latest(session, student, "quoted")
        if request is None:
            await say("You have no print waiting. Send the file with the caption */print* first.")
            return "print_nothing_to_confirm"
        cost = request.price_minor
        have = await wallet.balance(session, student)
        if have < cost:
            await say(f"This print costs *{wallet.naira(cost)}* and your wallet has {wallet.naira(have)}.\n\n"
                      f"*To add money:* {wallet.funding_instructions()}")
            return "print_needs_funds"
        if cost:
            session.add(WalletEntry(student=student, kind="charge", amount_minor=-cost, reference=f"print:{request.id}",
                                    note=f"Print {request.code}", created_by="chirpagent"))
        request.status = "paid"
        await session.commit()
        await say(f"Paid{' ' + wallet.naira(cost) if cost else ''}. Your print *{request.code}* is with the printer. "
                  f"I'll message you when it's ready. Balance: {wallet.naira(await wallet.balance(session, student))}.")
        await notify_admins(gateway, session, request)
        return "print_paid"

    if args.startswith("status") or (not media and not args):
        rows = (await session.execute(select(PrintRequest).where(PrintRequest.student == student)
                .order_by(PrintRequest.created_at.desc()).limit(5))).scalars().all()
        await say("\n".join(f"• {r.code} {r.file_name}: {r.status}" for r in rows) if rows else
                  "Send your finished document with the caption */print* (add e.g. *2 copies*) and I'll quote the price.")
        return "print_status"

    if media is None:
        await say("Attach the file you want printed and put */print* in the caption.")
        return "print_needs_file"

    copies = 1
    found = re.search(r"(\d{1,2})\s*cop", args) or re.search(r"\bx\s*(\d{1,2})\b", args)
    if found:
        copies = max(1, min(int(found.group(1)), 20))
    data = await get_storage_provider().read_file(media.storage_path) or b""
    pages = count_pages(data, payload.media.mimeType, payload.media.fileName or "")
    cost = await price(session, pages, copies)
    request = PrintRequest(
        code=secrets.token_hex(3).upper(), student=student, chat_jid=chat, copies=copies, price_minor=cost,
        file_name=(payload.media.fileName or "document")[:255], mime_type=payload.media.mimeType,
        storage_path=media.storage_path, pages=pages, status="quoted")
    session.add(request)
    await session.commit()
    detail = f"{pages} page{'s' if pages != 1 else ''}, " if pages else ""
    await say(f"🖨️ *{request.file_name}*: {detail}{copies} {'copy' if copies == 1 else 'copies'}.\n"
              f"Price: *{wallet.naira(cost)}*. Your wallet: {wallet.naira(await wallet.balance(session, student))}.\n\n"
              f"Reply */print yes* to pay and send it to the printer.")
    return "print_quoted"


async def set_status(session: AsyncSession, gateway, request: PrintRequest, new: str) -> None:
    """Move a request along (admin). Cancelling a paid one gives the money back. Tells the student."""
    if new not in NEXT.get(request.status, ()):
        raise ValueError(f"A {request.status} print cannot become {new}")
    refund = ""
    if new == "cancelled" and request.status != "quoted" and request.price_minor:
        session.add(WalletEntry(student=request.student, kind="topup", amount_minor=request.price_minor,
                                reference=f"refund:print:{request.id}", note=f"Refund print {request.code}", created_by="admin"))
        refund = f" {wallet.naira(request.price_minor)} went back to your wallet."
    request.status = new
    await session.flush()
    if request.status != "quoted":
        try:
            await gateway.send_text(to=request.chat_jid, text=MESSAGES[new].format(code=request.code, name=request.file_name, refund=refund))
        except Exception as exc:
            logger.warning("Could not tell student about print %s (%s)", request.code, type(exc).__name__)
