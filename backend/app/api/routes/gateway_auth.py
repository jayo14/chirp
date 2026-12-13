"""Encrypted backup of the WhatsApp gateway's login files. Only the gateway (X-Gateway-Secret) can use it."""
import re
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.crypto import decrypt_secret, encrypt_secret
from backend.app.core.database import get_db
from backend.app.core.security import verify_gateway_secret
from backend.app.models.base import utc_now
from backend.app.models.gateway_auth import GatewayAuthFile

router = APIRouter(prefix="/api/v1/gateway/auth-state", tags=["Gateway"], dependencies=[Depends(verify_gateway_secret)])

NAME = re.compile(r"^[A-Za-z0-9._@=+-]{1,255}$")
MAX_FILE_CHARS = 1_000_000
MAX_FILES_PER_REQUEST = 200


class SaveRequest(BaseModel):
    files: Dict[str, str] = Field(default_factory=dict)


class DeleteRequest(BaseModel):
    names: List[str] = Field(default_factory=list)


def _check(names) -> None:
    if len(names) > MAX_FILES_PER_REQUEST:
        raise HTTPException(413, "Too many files in one request")
    if any(not NAME.match(n) for n in names):
        raise HTTPException(422, "Invalid file name")


@router.get("")
async def load_all(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(GatewayAuthFile))).scalars().all()
    files: Dict[str, str] = {}
    for row in rows:
        try:
            files[row.name] = decrypt_secret(row.value)
        except ValueError:
            raise HTTPException(500, "Stored login cannot be decrypted; BACKEND_SECRET_KEY may have changed")
    return {"files": files}


@router.put("")
async def save(body: SaveRequest, db: AsyncSession = Depends(get_db)):
    _check(body.files)
    if any(len(v) > MAX_FILE_CHARS for v in body.files.values()):
        raise HTTPException(413, "File too large")
    existing = {r.name: r for r in (await db.execute(select(GatewayAuthFile).where(GatewayAuthFile.name.in_(list(body.files))))).scalars().all()} if body.files else {}
    for name, content in body.files.items():
        encrypted = encrypt_secret(content)
        if name in existing:
            existing[name].value = encrypted
            existing[name].updated_at = utc_now()
        else:
            db.add(GatewayAuthFile(name=name, value=encrypted))
    await db.commit()
    return {"saved": len(body.files)}


@router.post("/delete")
async def remove(body: DeleteRequest, db: AsyncSession = Depends(get_db)):
    _check(body.names)
    if body.names:
        await db.execute(delete(GatewayAuthFile).where(GatewayAuthFile.name.in_(body.names)))
        await db.commit()
    return {"deleted": len(body.names)}


@router.delete("")
async def remove_all(db: AsyncSession = Depends(get_db)):
    """Forget the whole backed-up login (the device was unlinked or logged out)."""
    await db.execute(delete(GatewayAuthFile))
    await db.commit()
    return {"deleted": "all"}
