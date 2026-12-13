from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.passwords import DUMMY_HASH, hash_password, verify_password
from backend.app.models.base import utc_now
from backend.app.models.dashboard_user import DashboardUser


def normalize_email(email: str) -> str:
    return email.strip().lower()


async def get_by_email(db: AsyncSession, email: str) -> Optional[DashboardUser]:
    return (await db.execute(select(DashboardUser).where(DashboardUser.email == normalize_email(email)))).scalars().first()


async def authenticate(db: AsyncSession, email: str, password: str) -> Optional[DashboardUser]:
    """Return the user when email and password match an active account, else None."""
    user = await get_by_email(db, email)
    valid = verify_password(password, user.password_hash if user else DUMMY_HASH)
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
