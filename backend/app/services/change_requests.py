"""Changes a classmate mentions in the group (postponed, cancelled, submitted) wait for an admin to confirm."""
import logging
import re
from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.change_request import ChangeRequest
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.group_directory import group_directory

logger = logging.getLogger(__name__)

LIVE = (AssignmentStatus.APPROVED, AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED)
_SUBMITTED = re.compile(r"\b(?:has been|have been|was|were)\s+(?:already\s+)?(?:submitted|collected)\b|\bwe(?:'ve| have)?\s+(?:already\s+)?submitted\b", re.I)
_NOT_YET = re.compile(r"\?|\b(?:not|never|if|when|until|should|must|will|to be)\b|n't\b", re.I)
_DECISION = re.compile(r"^\s*(confirm|dismiss)\s+([A-Za-z0-9]{6})[\s.!]*$", re.I)


def says_submitted(text: str) -> bool:
    return bool(_SUBMITTED.search(text or "")) and not _NOT_YET.search(text or "")


async def find_target(session: AsyncSession, group_jid: str, course_code: Optional[str]) -> Optional[Assignment]:
    """The live assignment meant in this group. Without a course code, only when there is just one to mean."""
    rows = (await session.execute(select(Assignment).where(Assignment.status.in_(LIVE))
                                  .order_by(Assignment.created_at.desc()))).scalars().all()
    rows = [a for a in rows if (a.target_group_jid or settings.CLASS_GROUP_JID) == group_jid]
    if course_code:
        code = course_code.replace(" ", "").upper()
        return next((a for a in rows if a.course_code.replace(" ", "").upper() == code), None)
    return rows[0] if len(rows) == 1 else None


def _describe(kind: str, assignment: Assignment, new_deadline: Optional[datetime], deadlines) -> str:
    name = f"*{assignment.course_code} – {assignment.title}*"
    if kind == "deadline_update":
        return f"{name} has a new deadline: *{deadlines.format_deadline_for_display(new_deadline)}*"
    return f"{name} has been " + ("*cancelled*" if kind == "cancellation" else "*submitted*")


async def apply(session: AsyncSession, gateway, publishing, deadlines, assignment: Assignment, kind: str,
                new_deadline: Optional[datetime], actor: str) -> None:
    """Make the change and tell the class group. Call only for something an admin said or confirmed."""
    repo, notifications = AssignmentRepository(session), NotificationRepository(session)
    group = assignment.target_group_jid or settings.CLASS_GROUP_JID
    announced = assignment.status != AssignmentStatus.PENDING_REVIEW
    message = None
    if kind == "deadline_update":
        assignment.deadline_at = new_deadline
        assignment.deadline_clarification_needed = False
        if announced:
            assignment.status = AssignmentStatus.UPDATED
            message = publishing.format_update_announcement(assignment, {"deadline"})
        reminder = deadlines.calculate_reminder_time(new_deadline)
        if reminder:
            await notifications.replace_reminder(assignment.id, group, reminder)
    else:
        cancelled = kind == "cancellation"
        assignment.status = AssignmentStatus.CANCELLED if cancelled else AssignmentStatus.COMPLETED
        await notifications.cancel_for_assignment(assignment.id)
        if announced:
            title = f"*{assignment.course_code} - {assignment.title}*"
            message = (f"⚠️ *ASSIGNMENT CANCELLED*\n\nThe assignment for {title} has been cancelled.\nNo submission is required."
                       if cancelled else f"✅ *SUBMITTED*\n\n{title} is marked as submitted. No more reminders for it.")
    await repo.log_audit(assignment_id=assignment.id, action="cancelled" if kind == "cancellation" else kind, actor_jid=actor,
                         new_state={"new_deadline": str(new_deadline)} if new_deadline else None)
    await session.flush()
    if message:
        await gateway.send_text(to=group, text=message)


async def _admins(gateway, admin_repo, group_jid: str) -> list[str]:
    jids = list(await admin_repo.get_all_active_admin_jids(settings.admin_jid_list))
    groups = await group_directory.groups(gateway) or []
    jids += next((g.get("admins", []) for g in groups if g.get("jid") == group_jid), [])
    unique = {admin_repo.normalize_jid(j): admin_repo.to_whatsapp_jid(j) for j in jids}
    return list(unique.values())


async def ask_admins(session: AsyncSession, gateway, admin_repo, deadlines, assignment: Assignment, kind: str,
                     new_deadline: Optional[datetime], message: str, requested_by: str) -> ChangeRequest:
    """Store what was said and ask every admin of that class. Nothing changes until one of them confirms."""
    older = (await session.execute(select(ChangeRequest).where(
        ChangeRequest.assignment_id == assignment.id, ChangeRequest.status == "pending"))).scalars().all()
    same = next((r for r in older if r.kind == kind and str(r.new_deadline)[:16] == str(new_deadline)[:16]), None)
    if same is not None:
        return same  # five classmates saying it is still one question for the admins
    for row in older:
        row.status = "dismissed"
    request = ChangeRequest(assignment_id=assignment.id, kind=kind, new_deadline=new_deadline,
                            message=message[:500], requested_by=requested_by)
    session.add(request)
    await session.flush()
    group = assignment.target_group_jid or settings.CLASS_GROUP_JID
    text = (f"❓ *Please confirm*\n\nSomeone in the class group said:\n“{message[:300]}”\n\n"
            f"Is it true that {_describe(kind, assignment, new_deadline, deadlines)}?\n\n"
            f"Reply *confirm {assignment.short_code}* or *dismiss {assignment.short_code}*.")
    for jid in await _admins(gateway, admin_repo, group):
        try:
            await gateway.send_text(to=jid, text=text)
        except Exception as exc:
            logger.warning("Could not ask admin %s to confirm a change (%s)", jid, type(exc).__name__)
    return request


async def decide(session: AsyncSession, gateway, publishing, deadlines, text: str, sender_jid: str,
                 is_super_admin: bool, class_scope: set) -> Optional[str]:
    """An admin's "confirm ABC123" / "dismiss ABC123". None when the message is not about a waiting change."""
    match = _DECISION.match(text or "")
    if not match:
        return None
    found = (await session.execute(select(ChangeRequest, Assignment).join(Assignment, Assignment.id == ChangeRequest.assignment_id)
             .where(Assignment.short_code == match.group(2).upper()).order_by(ChangeRequest.created_at.desc()))).all()
    if not found:
        return None
    request, assignment = found[0]
    if not is_super_admin and (assignment.target_group_jid or settings.CLASS_GROUP_JID) not in class_scope:
        return "That assignment belongs to another class."
    if request.status != "pending":
        return "That change has already been decided."
    request.decided_by = sender_jid
    if match.group(1).lower() == "dismiss":
        request.status = "dismissed"
        return f"Okay, nothing changed for {assignment.course_code}."
    if assignment.status not in LIVE:
        request.status = "dismissed"
        return f"{assignment.course_code} is no longer active, so nothing changed."
    request.status = "confirmed"
    await apply(session, gateway, publishing, deadlines, assignment, request.kind, request.new_deadline, sender_jid)
    return f"✅ Done. The class group has been told about {assignment.course_code}."
