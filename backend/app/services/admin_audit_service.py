from typing import Any, Optional

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.audit import AdminAuditEvent


def actor_from_request(request: Request) -> str:
    """The signed-in dashboard user if any; otherwise the actor header sent with the admin API key."""
    session_user = getattr(request.state, "dashboard_user", None)
    if session_user is not None:
        return session_user.email[:255]
    actor = request.headers.get("x-admin-actor", "api-key-admin").strip()
    return actor[:255] or "api-key-admin"


async def record_admin_event(
    session: AsyncSession,
    *,
    actor: str,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> AdminAuditEvent:
    event = AdminAuditEvent(
        actor=actor,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details or {},
    )
    session.add(event)
    await session.flush()
    return event
