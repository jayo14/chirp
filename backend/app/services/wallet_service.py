"""Student wallets: money an admin has received is credited, and each paid draft is deducted.

No payment provider is connected, so Chirp never moves money. An admin records a top-up after receiving it.
"""
import math
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.assignment import Assignment
from backend.app.models.wallet import WalletEntry
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.services import runtime_settings


def student_key(jid_or_phone: str) -> str:
    return AdminRepository.normalize_jid(jid_or_phone)


def naira(minor: int) -> str:
    return f"₦{minor / 100:,.0f}" if minor % 100 == 0 else f"₦{minor / 100:,.2f}"


async def balance(session: AsyncSession, student: str) -> int:
    total = await session.execute(select(func.coalesce(func.sum(WalletEntry.amount_minor), 0)).where(WalletEntry.student == student))
    return int(total.scalar_one())


async def recent(session: AsyncSession, student: str, limit: int = 5) -> list[WalletEntry]:
    rows = await session.execute(select(WalletEntry).where(WalletEntry.student == student)
                                 .order_by(WalletEntry.created_at.desc()).limit(limit))
    return list(rows.scalars().all())


def charge_reference(student: str, assignment_id: str) -> str:
    return f"charge:{student}:{assignment_id}"


async def has_paid(session: AsyncSession, student: str, assignment_id: str) -> bool:
    found = await session.execute(select(WalletEntry.id).where(WalletEntry.reference == charge_reference(student, assignment_id)))
    return found.first() is not None


async def price(session: AsyncSession, assignment: Assignment, now: Optional[datetime] = None) -> int:
    """Price in kobo: a base, plus each question, plus length, plus a rush fee close to the deadline."""
    get = runtime_settings.get
    total = await get(session, "DRAFT_BASE_PRICE")
    total += await get(session, "DRAFT_QUESTION_PRICE") * len(assignment.questions or [])
    words = len((assignment.description or "").split()) + sum(len(str(q).split()) for q in assignment.questions or [])
    total += await get(session, "DRAFT_LENGTH_PRICE") * (words // 100)
    if assignment.deadline_at is not None:
        due = assignment.deadline_at if assignment.deadline_at.tzinfo else assignment.deadline_at.replace(tzinfo=timezone.utc)
        hours = (due - (now or datetime.now(timezone.utc))).total_seconds() / 3600
        if hours < await get(session, "DRAFT_RUSH_HOURS"):
            total *= 1 + await get(session, "DRAFT_RUSH_PERCENT") / 100
    return math.ceil(total) * 100


def funding_instructions() -> str:
    from backend.app.services import funding_service
    if funding_service.enabled():
        return "send */fund 2000* (any amount) and I'll give you a payment link."
    return settings.WALLET_FUNDING_INSTRUCTIONS or "Ask your Chirp admin how to add money."
