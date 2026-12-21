"""Dashboard sign-in. Public by design: the credentials are the authentication. Guessing is rate-limited."""
import asyncio
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.models.dashboard_user import DashboardUser
from backend.app.services import auth_guard_service as guard
from backend.app.services import dashboard_user_service as users

router = APIRouter(prefix="/api/v1/auth", tags=["Dashboard auth"])


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=512)
    client_ip: Optional[str] = Field(default=None, max_length=64)  # forwarded by the dashboard server for lockout


def _user_out(user: DashboardUser) -> dict:
    return {"id": user.id, "email": user.email, "name": user.name, "role": user.role}


def _bearer(authorization: Optional[str]) -> str:
    return authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else ""


async def current_user(authorization: Optional[str] = Header(None), db: AsyncSession = Depends(get_db)) -> DashboardUser:
    user = await users.resolve_session(db, _bearer(authorization))
    if user is None:
        raise HTTPException(401, "Not signed in")
    return user


# One attempt at a time: parallel guesses cannot all pass the lockout check before any failure is recorded,
# and a flood cannot run many memory-hard password hashes at once. (In-process: run a single backend worker.)
_login_lock = asyncio.Lock()


@router.post("/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    async with _login_lock:
        return await _attempt_login(body, db)


async def _attempt_login(body: LoginRequest, db: AsyncSession) -> dict:
    keys = [f"email:{users.normalize_email(body.email)[:254]}"] + ([f"ip:{body.client_ip}"] if body.client_ip else [])
    wait = await guard.lockout_seconds(db, keys)
    if wait > 0:
        raise HTTPException(429, f"Too many attempts. Try again in {wait} seconds.", headers={"Retry-After": str(wait)})
    user = await users.authenticate(db, body.email, body.password)
    if user is None:
        await guard.record_failure(db, keys)
        await db.commit()
        raise HTTPException(401, "Invalid email or password")
    await guard.record_success(db, keys)
    token, expires = await users.create_session(db, user)
    await db.commit()
    return {"token": token, "expires_at": expires.isoformat(), "user": _user_out(user)}


@router.get("/session")
async def session(user: DashboardUser = Depends(current_user)):
    return {"user": _user_out(user)}


@router.post("/logout")
async def logout(authorization: Optional[str] = Header(None), db: AsyncSession = Depends(get_db)):
    await users.revoke_session(db, _bearer(authorization))
    await db.commit()
    return {"ok": True}
