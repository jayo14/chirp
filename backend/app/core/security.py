import secrets
from typing import Optional
from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.config import settings


def _matches(supplied: str, expected: str) -> bool:
    """Constant-time comparison. ``compare_digest`` raises on non-ASCII text, so compare bytes."""
    return secrets.compare_digest(supplied.encode(), expected.encode())


async def verify_gateway_secret(
    x_gateway_secret: Optional[str] = Header(None, description="Secret shared between WhatsApp Gateway and Backend")
) -> str:
    if not x_gateway_secret or not _matches(x_gateway_secret, settings.WHATSAPP_GATEWAY_SECRET):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Gateway-Secret header",
        )
    return x_gateway_secret


async def verify_admin_auth(
    request: Request,
    x_admin_api_key: Optional[str] = Header(None, description="Administrative API Key"),
    authorization: Optional[str] = Header(None, description="Bearer token authentication"),
    db: AsyncSession = Depends(get_db),
) -> str:
    """Accept the admin API key (scripts, CLI) or a dashboard session token (signed-in super-admin).

    A session token identifies the user, so the audit actor and role come from it and cannot be set by the caller.
    """
    from backend.app.services import dashboard_user_service

    bearer = authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else None
    api_key = x_admin_api_key or bearer
    if api_key and _matches(api_key, settings.ADMIN_API_KEY):
        return api_key
    if bearer:
        user = await dashboard_user_service.resolve_session(db, bearer)
        if user is not None:
            request.state.dashboard_user = user
            return bearer
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Forbidden: Invalid or missing administrator credentials",
    )


ROLE_RANK = {"moderator": 1, "admin": 2, "super_admin": 3}


async def resolve_actor_role(request: Request, db: AsyncSession) -> str:
    """Role of the acting administrator.

    The API key authenticates the caller. If X-Admin-Actor names a registered
    administrator, that administrator's stored role (and active flag) applies.
    Unregistered actors (the dashboard login, API-key scripts) hold the key and
    are treated as super_admin.
    """
    from backend.app.models.admin import Administrator

    session_user = getattr(request.state, "dashboard_user", None)
    if session_user is not None:
        return session_user.role if session_user.role in ROLE_RANK else "moderator"

    actor = request.headers.get("x-admin-actor", "").strip()
    if not actor:
        return "super_admin"
    row = (
        await db.execute(
            select(Administrator).where(
                (Administrator.phone_or_jid == actor) | (Administrator.name == actor)
            )
        )
    ).scalars().first()
    if row is None:
        return "super_admin"
    if not row.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator account is disabled")
    return row.role if row.role in ROLE_RANK else "moderator"


def require_role(minimum: str):
    """Dependency enforcing a minimum administrator role server-side."""

    async def dependency(request: Request, db: AsyncSession = Depends(get_db)) -> str:
        role = await resolve_actor_role(request, db)
        if ROLE_RANK[role] < ROLE_RANK[minimum]:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                f"This action requires the {minimum} role",
            )
        return role

    return dependency
