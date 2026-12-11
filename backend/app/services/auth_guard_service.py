import hashlib
from datetime import datetime, timedelta, timezone
from typing import Iterable

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.auth_guard import LoginGuardEntry, RevokedSession

MAX_FREE_ATTEMPTS = 5
BASE_LOCK_SECONDS = 30
MAX_LOCK_SECONDS = 15 * 60
STALE_AFTER = timedelta(hours=1)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def hash_key(raw: str) -> str:
    """Keys are hashed so IP addresses and emails are not stored in the clear."""
    return hashlib.sha256(raw.encode()).hexdigest()


async def lockout_seconds(session: AsyncSession, keys: Iterable[str], now: datetime | None = None) -> int:
    now = now or _now()
    rows = (await session.execute(select(LoginGuardEntry).where(LoginGuardEntry.key.in_([hash_key(k) for k in keys])))).scalars().all()
    wait = 0
    for row in rows:
        if row.locked_until and _aware(row.locked_until) > now:
            wait = max(wait, int((_aware(row.locked_until) - now).total_seconds()) + 1)
    return wait


async def record_failure(session: AsyncSession, keys: Iterable[str], now: datetime | None = None) -> None:
    now = now or _now()
    await session.execute(delete(LoginGuardEntry).where(LoginGuardEntry.last_attempt_at < now - STALE_AFTER))
    for raw in keys:
        key = hash_key(raw)
        row = await session.get(LoginGuardEntry, key)
        if row is None:
            row = LoginGuardEntry(key=key, failures=0)
            session.add(row)
        row.failures = (row.failures or 0) + 1
        row.last_attempt_at = now
        if row.failures >= MAX_FREE_ATTEMPTS:
            seconds = min(BASE_LOCK_SECONDS * 2 ** (row.failures - MAX_FREE_ATTEMPTS), MAX_LOCK_SECONDS)
            row.locked_until = now + timedelta(seconds=seconds)
    await session.flush()


async def record_success(session: AsyncSession, keys: Iterable[str]) -> None:
    await session.execute(delete(LoginGuardEntry).where(LoginGuardEntry.key.in_([hash_key(k) for k in keys])))


async def revoke_session(session: AsyncSession, session_id: str, expires_at: datetime) -> None:
    now = _now()
    await session.execute(delete(RevokedSession).where(RevokedSession.expires_at < now))
    if await session.get(RevokedSession, session_id) is None:
        session.add(RevokedSession(session_id=session_id, expires_at=expires_at))
    await session.flush()


async def is_revoked(session: AsyncSession, session_id: str) -> bool:
    return await session.get(RevokedSession, session_id) is not None
