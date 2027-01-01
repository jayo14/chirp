from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.admin_resource import AdminResource
from backend.app.services.assignment_extraction.heuristics import normalise_course
from backend.app.services.group_directory import group_directory


async def served_groups(session: AsyncSession) -> list[str]:
    """Every class group Chirp works in: the default one, then the registered classes that are active."""
    rows = (await session.execute(
        select(AdminResource.data).where(AdminResource.kind == "classes", AdminResource.status == "active")
        .order_by(AdminResource.created_at)
    )).scalars().all()
    groups = [settings.CLASS_GROUP_JID or "", *(str((d or {}).get("group_jid") or "").strip() for d in rows)]
    return [g for g in dict.fromkeys(groups) if g]


async def class_reviewer(session: AsyncSession, group_jid: str | None) -> str | None:
    """The person who linked this class group to Chirp, who reviews what is found in it."""
    if not group_jid:
        return None
    rows = (await session.execute(
        select(AdminResource).where(AdminResource.kind == "classes", AdminResource.status == "active")
    )).scalars().all()
    data = next((r.data for r in rows if (r.data or {}).get("group_jid") == group_jid), None) or {}
    return data.get("reviewer_jid") or data.get("rep_phone") or None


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


async def class_group_for_sender(session: AsyncSession, gateway, sender_jid: str, course_code: str) -> str | None:
    """Where work sent to Chirp in a private chat belongs: the sender's own class, not another class with the same course."""
    by_course = await class_group_for_course(session, course_code)
    mine = await group_directory.member_groups(gateway, sender_jid, await served_groups(session))
    return next(iter(mine)) if len(mine) == 1 else by_course
