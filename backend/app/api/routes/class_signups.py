"""Public onboarding endpoints (no login: anyone can ask for Chirp) and the admin list of sign-ups."""
import re
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import require_role, verify_admin_auth
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.models.class_signup import ClassSignup
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.services import class_signup_service as signups

public_router = APIRouter(prefix="/api/v1/public", tags=["Onboarding"])
admin_router = APIRouter(prefix="/api/v1/admin/class-signups", tags=["Onboarding"], dependencies=[Depends(verify_admin_auth)])


class SignupRequest(BaseModel):
    rep_name: str = Field(min_length=2, max_length=120)
    whatsapp_number: str = Field(min_length=7, max_length=30)
    email: Optional[str] = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    school: str = Field(min_length=2, max_length=160)
    class_name: str = Field(min_length=2, max_length=160)
    class_size: Optional[int] = Field(default=None, ge=2, le=5000)
    client_ip: Optional[str] = Field(default=None, max_length=64)  # forwarded by the website server for abuse limiting
    website: str = Field(default="", max_length=200)  # honeypot: real people leave it empty


_last_number: Optional[str] = None


async def bot_number() -> Optional[str]:
    """The public number people add to their group: configured, or the number currently linked (or last seen linked)."""
    global _last_number
    if settings.BOT_PUBLIC_NUMBER:
        return re.sub(r"\D", "", settings.BOT_PUBLIC_NUMBER) or None
    status = await WhatsAppGatewayClient().get_status()
    phone = str(status.get("connectedPhone") or "").split(":")[0].split("@")[0]
    if phone.isdigit():
        _last_number = phone
    return _last_number


def _public_view(signup: ClassSignup) -> dict:
    return {
        "id": signup.id, "status": signups.effective_status(signup), "class_name": signup.class_name, "school": signup.school,
        "code": signup.link_code, "code_expires_at": signup.code_expires_at.isoformat(),
        "trial_ends_at": signup.trial_ends_at.isoformat() if signup.trial_ends_at else None,
    }


async def _tell_admins(signup: ClassSignup) -> None:
    from backend.app.core.database import async_session_maker

    try:
        async with async_session_maker() as db:
            jids = await AdminRepository(db).get_all_active_admin_jids(settings.admin_jid_list)
        gateway = WhatsAppGatewayClient()
        text = f"🆕 New Chirp class sign-up: {signup.class_name} ({signup.school}). By: {signup.rep_name}, +{signup.rep_phone}."
        for jid in jids:
            await gateway.send_text(to=jid, text=text)
    except Exception:  # a notification problem must never affect the sign-up
        pass


@public_router.post("/signups", status_code=201)
async def create_signup(body: SignupRequest, request: Request, background: BackgroundTasks, db: AsyncSession = Depends(get_db)):
    if body.website:  # bots fill hidden fields; answer like success without storing anything
        return {"id": "0" * 36, "token": "", "code": "CHIRP-000000", "bot_number": await bot_number(), "trial_days": settings.TRIAL_DAYS}
    try:
        signup, token = await signups.create_signup(
            db, rep_name=body.rep_name, whatsapp_number=body.whatsapp_number, email=body.email, school=body.school,
            class_name=body.class_name, class_size=body.class_size,
            client_ip=body.client_ip or (request.client.host if request.client else None))
    except signups.SignupError as exc:
        raise HTTPException(status_code=422 if "valid" in str(exc) else 429, detail=str(exc))
    await db.commit()
    background.add_task(_tell_admins, signup)
    return {**_public_view(signup), "token": token, "bot_number": await bot_number(), "trial_days": settings.TRIAL_DAYS}


@public_router.get("/signups/{signup_id}")
async def signup_status(signup_id: str, token: str = Query(min_length=10, max_length=100), db: AsyncSession = Depends(get_db)):
    signup = await signups.get_for_status(db, signup_id, token)
    if signup is None:
        raise HTTPException(status_code=404, detail="Sign-up not found")
    return {**_public_view(signup), "bot_number": _last_number or await bot_number()}


@admin_router.get("")
async def list_signups(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(ClassSignup).order_by(ClassSignup.created_at.desc()).limit(200))).scalars().all()
    return [{
        "id": r.id, "created_at": r.created_at.isoformat(), "status": signups.effective_status(r), "class_name": r.class_name,
        "school": r.school, "class_size": r.class_size, "rep_name": r.rep_name, "rep_phone": r.rep_phone, "rep_email": r.rep_email,
        "group_jid": r.group_jid, "trial_ends_at": r.trial_ends_at.isoformat() if r.trial_ends_at else None,
        "subscription_id": r.subscription_id,
    } for r in rows]


class AdminLinkRequest(BaseModel):
    group_jid: str = Field(min_length=5, max_length=128, pattern=r"^[0-9A-Za-z._-]+@g\.us$")


@admin_router.post("/{signup_id}/link", dependencies=[Depends(require_role("admin"))])
async def link_signup_to_group(signup_id: str, body: AdminLinkRequest, db: AsyncSession = Depends(get_db)):
    """A super admin links a pending sign-up to a group Chirp is already in (no need for the rep to send the code)."""
    from backend.app.services.group_directory import group_directory

    gateway = WhatsAppGatewayClient()
    groups = await group_directory.groups(gateway, force=True)
    if groups is None or not any(g.get("jid") == body.group_jid for g in groups):
        raise HTTPException(status_code=422, detail="Chirp is not in that WhatsApp group")
    signup = await db.get(ClassSignup, signup_id)
    if signup is None:
        raise HTTPException(status_code=404, detail="Sign-up not found")
    linked, message = await signups.link_group(db, signup.link_code, body.group_jid)
    if linked is None:
        raise HTTPException(status_code=409, detail=message)
    await db.commit()
    await gateway.send_text(to=body.group_jid, text=message)
    return {"ok": True, "class_name": linked.class_name}
