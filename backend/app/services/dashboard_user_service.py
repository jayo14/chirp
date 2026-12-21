import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.passwords import DUMMY_HASH, hash_password, verify_password
from backend.app.models.base import utc_now
from backend.app.models.dashboard_user import DashboardSession, DashboardUser


def normalize_email(email: str) -> str:
    return email.strip().lower()


async def get_by_email(db: AsyncSession, email: str) -> Optional[DashboardUser]:
    return (await db.execute(select(DashboardUser).where(DashboardUser.email == normalize_email(email)))).scalars().first()


async def authenticate(db: AsyncSession, email: str, password: str) -> Optional[DashboardUser]:
    """Return the user when email and password match an active account, else None."""
    user = await get_by_email(db, email)
    # Off the event loop: hashing takes long enough to stall every other request.
    valid = await asyncio.to_thread(verify_password, password, user.password_hash if user else DUMMY_HASH)
    if user is None or not valid or not user.is_active:
        return None
    user.last_login_at = utc_now()
    return user


async def create_user(db: AsyncSession, email: str, password: str, name: Optional[str] = None) -> DashboardUser:
    email = normalize_email(email)
    if "@" not in email or len(email) > 254:
        raise ValueError("A valid email is required")
    if await get_by_email(db, email):
        raise ValueError("A dashboard user with this email already exists")
    user = DashboardUser(email=email, password_hash=hash_password(password), name=name)
    db.add(user)
    await db.flush()
    return user


async def set_password(db: AsyncSession, email: str, password: str) -> DashboardUser:
    user = await get_by_email(db, email)
    if user is None:
        raise ValueError("No dashboard user with this email")
    user.password_hash = hash_password(password)
    return user


SESSION_TTL = timedelta(hours=8)  # idle limit: every use of the dashboard pushes the end of the session out again
SESSION_MAX_AGE = timedelta(days=30)  # however active, sign in again after this long


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def create_session(db: AsyncSession, user: DashboardUser) -> tuple[str, datetime]:
    """Start a session. The raw token is returned once; only its hash is stored."""
    now = utc_now()
    await db.execute(delete(DashboardSession).where(DashboardSession.expires_at < now))  # tidy expired rows
    token = secrets.token_urlsafe(32)
    expires = now + SESSION_TTL
    db.add(DashboardSession(token_hash=_hash_token(token), user_id=user.id, expires_at=expires))
    await db.flush()
    return token, expires


async def resolve_session(db: AsyncSession, token: str) -> Optional[DashboardUser]:
    """The active user behind a session token, or None if it is unknown, expired, revoked or the user is disabled."""
    if not token or len(token) > 200:
        return None
    row = (await db.execute(select(DashboardSession).where(DashboardSession.token_hash == _hash_token(token)))).scalars().first()
    if row is None or row.revoked_at is not None:
        return None
    expires = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=utc_now().tzinfo)
    now = utc_now()
    if expires <= now:
        return None
    user = await db.get(DashboardUser, row.user_id)
    if not (user and user.is_active):
        return None
    # Sliding expiry: someone who keeps using the dashboard is not signed out at a fixed time. Renewed only once
    # less than half the idle window is left, so ordinary requests do not write to the database.
    if expires - now < SESSION_TTL / 2:
        created = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=now.tzinfo)
        renewed = min(now + SESSION_TTL, created + SESSION_MAX_AGE)
        if renewed > expires:
            row.expires_at = renewed
            await db.commit()
    return user


async def revoke_session(db: AsyncSession, token: str) -> None:
    row = (await db.execute(select(DashboardSession).where(DashboardSession.token_hash == _hash_token(token)))).scalars().first()
    if row is not None and row.revoked_at is None:
        row.revoked_at = utc_now()
