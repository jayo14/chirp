from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.admin_resource import AdminResource


async def class_group_for_course(session: AsyncSession, course_code: str) -> str | None:
    """Resolve an active class's registered WhatsApp destination by course code."""
    rows = (await session.execute(
        select(AdminResource).where(
            AdminResource.kind == "classes",
            AdminResource.status == "active",
        )
    )).scalars().all()
    wanted = course_code.strip().casefold()
    for row in rows:
        data = row.data or {}
        code = str(data.get("course_code", "")).strip().casefold()
        group_jid = str(data.get("group_jid", "")).strip()
        if code == wanted and group_jid:
            return group_jid
    return settings.CLASS_GROUP_JID or None
