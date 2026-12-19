from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.admin_resource import AdminResource
from backend.app.services.assignment_extraction.heuristics import normalise_course


async def class_group_for_course(session: AsyncSession, course_code: str) -> str | None:
    """Resolve an active class's registered WhatsApp destination by course code."""
    rows = (await session.execute(
        select(AdminResource).where(
            AdminResource.kind == "classes",
            AdminResource.status == "active",
        )
    )).scalars().all()
    # "CSC 301", "csc301" and "CSC-301" are one course; compare them the same way on both sides.
    wanted = normalise_course(course_code)
    if wanted in {"UNKNOWN", "MANUALREVIEW"}:
        wanted = ""  # a placeholder names no class
    for row in rows:
        data = row.data or {}
        code = normalise_course(str(data.get("course_code", "")))
        group_jid = str(data.get("group_jid", "")).strip()
        if wanted and code == wanted and group_jid:
            return group_jid
    return settings.CLASS_GROUP_JID or None
