import re
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth
from backend.app.services import auth_guard_service as guard

router = APIRouter(prefix="/api/v1/admin/auth-guard", tags=["Auth guard"], dependencies=[Depends(verify_admin_auth)])


class Keys(BaseModel):
    keys: List[str] = Field(min_length=1, max_length=4)


class RevokeRequest(BaseModel):
    session_id: str = Field(pattern=r"^[0-9a-f]{8,64}$")
    expires_at: int  # unix seconds


@router.post("/check")
async def check(body: Keys, db: AsyncSession = Depends(get_db)):
    return {"wait_seconds": await guard.lockout_seconds(db, body.keys)}


@router.post("/failure")
async def failure(body: Keys, db: AsyncSession = Depends(get_db)):
    await guard.record_failure(db, body.keys)
    await db.commit()
    return {"wait_seconds": await guard.lockout_seconds(db, body.keys)}


@router.post("/success")
async def success(body: Keys, db: AsyncSession = Depends(get_db)):
    await guard.record_success(db, body.keys)
    await db.commit()
    return {"ok": True}


@router.post("/revoke")
async def revoke(body: RevokeRequest, db: AsyncSession = Depends(get_db)):
    await guard.revoke_session(db, body.session_id, datetime.fromtimestamp(body.expires_at, timezone.utc))
    await db.commit()
    return {"revoked": True}


@router.get("/revoked/{session_id}")
async def revoked(session_id: str, db: AsyncSession = Depends(get_db)):
    if not re.fullmatch(r"[0-9a-f]{8,64}", session_id):
        return {"revoked": True}
    return {"revoked": await guard.is_revoked(db, session_id)}
