"""ChirpAgent workflow runner: executes a workflow's steps from a registry of built-in actions.

Every action supports a dry run that reports what it would do without side effects.
"""
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Awaitable, Callable, Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.business import AgentRun, AgentWorkflow
from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.class_routing import served_groups
from backend.app.services.notifications.digest import queue_weekly_digests


@dataclass
class ActionContext:
    session: AsyncSession
    dry_run: bool
    gateway: WhatsAppGatewayClient


ActionFn = Callable[[ActionContext], Awaitable[str]]


async def _retry_failed(ctx: ActionContext) -> str:
    failed = (await ctx.session.execute(select(ScheduledNotification.id).where(ScheduledNotification.status == NotificationStatus.FAILED))).scalars().all()
    if ctx.dry_run:
        return f"Would retry {len(failed)} failed notification(s)"
    repo = NotificationRepository(ctx.session)
    retried = 0
    for nid in failed:
        if await repo.retry(nid):
            retried += 1
    return f"Re-queued {retried} failed notification(s)"


async def _digest(ctx: ActionContext) -> str:
    if ctx.dry_run:
        groups = await served_groups(ctx.session)
        upcoming = await AssignmentRepository(ctx.session).list_active_upcoming(datetime.now(timezone.utc), set(groups))
        return f"Would queue the weekly digest for {len(groups)} class(es), covering {len(upcoming)} upcoming assignment(s)"
    queued = await queue_weekly_digests(ctx.session, datetime.now(timezone.utc))
    return f"Queued the weekly digest for {len(queued)} class(es)"


async def _mark_overdue(ctx: ActionContext) -> str:
    now = datetime.now(timezone.utc)
    if ctx.dry_run:
        count = (await ctx.session.execute(select(func.count()).select_from(Assignment).where(
            Assignment.status == AssignmentStatus.PUBLISHED, Assignment.deadline_at.is_not(None), Assignment.deadline_at < now))).scalar_one()
        return f"Would mark {count} published assignment(s) overdue"
    count = await AssignmentRepository(ctx.session).mark_overdue_assignments(now)
    return f"Marked {count} assignment(s) overdue"


async def _remind_admins(ctx: ActionContext) -> str:
    pending = await AssignmentRepository(ctx.session).list_pending_reviews()
    admins = await AdminRepository(ctx.session).get_all_active_admin_jids(settings.admin_jid_list)
    if not pending:
        return "No assignments are waiting for review"
    if ctx.dry_run:
        return f"Would tell {len(admins)} admin(s) that {len(pending)} assignment(s) await review"
    text = f"📝 {len(pending)} assignment(s) are waiting for review: " + ", ".join(a.short_code for a in pending[:10])
    sent = 0
    for jid in admins:
        if (await ctx.gateway.send_text(to=jid, text=text)).get("success"):
            sent += 1
    if admins and sent == 0:
        raise RuntimeError("WhatsApp gateway did not deliver any admin reminder")
    return f"Reminded {sent} of {len(admins)} admin(s) about {len(pending)} pending assignment(s)"


async def _deadline_reminders(ctx: ActionContext) -> str:
    """Remind the class about published work due in the next 24 hours that has no reminder queued or sent."""
    from datetime import timedelta

    now = datetime.now(timezone.utc)
    due = (await ctx.session.execute(select(Assignment).where(
        Assignment.status.in_([AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED]),
        Assignment.deadline_at.is_not(None), Assignment.deadline_at > now, Assignment.deadline_at <= now + timedelta(hours=24),
        Assignment.deadline_clarification_needed.is_(False),
    ))).scalars().all()
    covered = set((await ctx.session.execute(select(ScheduledNotification.assignment_id).where(
        ScheduledNotification.notification_type == NotificationType.REMINDER_24H,
        ScheduledNotification.status.in_([NotificationStatus.PENDING, NotificationStatus.CLAIMED, NotificationStatus.SENT]),
        ScheduledNotification.assignment_id.in_([a.id for a in due]) if due else False,
    ))).scalars().all())
    missing = [a for a in due if a.id not in covered]
    if not due:
        return "Nothing is due in the next 24 hours"
    if ctx.dry_run:
        return f"Would queue {len(missing)} reminder(s); {len(due) - len(missing)} of {len(due)} due assignment(s) already have one"
    repo = NotificationRepository(ctx.session)
    for a in missing:
        await repo.create_notification(
            notification_type=NotificationType.REMINDER_24H, target_jid=a.target_group_jid or settings.CLASS_GROUP_JID,
            scheduled_for=now, assignment_id=a.id)
    return f"Queued {len(missing)} reminder(s); {len(due) - len(missing)} already had one"


async def _chase_clarifications(ctx: ActionContext) -> str:
    """Ask admins to settle the deadline of assignments that were captured without a clear one."""
    open_states = [AssignmentStatus.PENDING_REVIEW, AssignmentStatus.APPROVED, AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED]
    unclear = (await ctx.session.execute(select(Assignment).where(
        Assignment.deadline_clarification_needed.is_(True), Assignment.status.in_(open_states)))).scalars().all()
    if not unclear:
        return "No assignments are waiting for a clearer deadline"
    admins = await AdminRepository(ctx.session).get_all_active_admin_jids(settings.admin_jid_list)
    if ctx.dry_run:
        return f"Would ask {len(admins)} admin(s) to confirm the deadline of {len(unclear)} assignment(s)"
    lines = [f"• {a.short_code}: {a.course_code} - {a.title}" for a in unclear[:10]]
    text = ("⏰ These assignments have no clear deadline yet:\n" + "\n".join(lines)
            + "\n\nReply `/edit <ID> deadline=YYYY-MM-DD` to set one.")
    sent = 0
    for jid in admins:
        if (await ctx.gateway.send_text(to=jid, text=text)).get("success"):
            sent += 1
    if admins and sent == 0:
        raise RuntimeError("WhatsApp gateway did not deliver any clarification request")
    return f"Asked {sent} of {len(admins)} admin(s) to confirm {len(unclear)} deadline(s)"


ACTIONS: dict[str, tuple[str, ActionFn]] = {
    "retry_failed_notifications": ("Re-queue notifications that failed to send", _retry_failed),
    "queue_weekly_digest": ("Queue the weekly assignment digest for every class", _digest),
    "mark_overdue_assignments": ("Mark published assignments past their deadline as overdue", _mark_overdue),
    "remind_admins_pending_review": ("WhatsApp admins about assignments awaiting review", _remind_admins),
    "send_deadline_reminders": ("Remind the class about work due in the next 24 hours", _deadline_reminders),
    "chase_unclear_deadlines": ("Ask admins to confirm deadlines that were unclear", _chase_clarifications),
}


async def run_workflow(
    session: AsyncSession, workflow: AgentWorkflow, *, dry_run: bool, actor: str, gateway: Optional[WhatsAppGatewayClient] = None,
) -> AgentRun:
    started = datetime.now(timezone.utc)
    run = AgentRun(workflow_id=workflow.id, dry_run=dry_run, triggered_by=actor[:255], started_at=started, status="running", step_results=[])
    session.add(run)
    await session.flush()
    ctx = ActionContext(session=session, dry_run=dry_run, gateway=gateway or WhatsAppGatewayClient())
    results: list[dict] = []
    failed: Optional[str] = None
    for index, step in enumerate(workflow.steps or []):
        name = step.get("action")
        began = time.perf_counter()
        entry = {"step": index + 1, "action": name, "status": "succeeded", "detail": ""}
        spec = ACTIONS.get(name)
        if spec is None:
            entry.update(status="failed", detail="Unknown action")
            failed = f"Step {index + 1}: unknown action '{name}'"
        else:
            try:
                async with session.begin_nested():
                    entry["detail"] = await spec[1](ctx)
            except Exception as exc:
                entry.update(status="failed", detail=f"{type(exc).__name__}: {str(exc)[:200]}")
                failed = f"Step {index + 1} ({name}) failed"
        entry["duration_ms"] = round((time.perf_counter() - began) * 1000)
        results.append(entry)
        if failed:
            results.extend({"step": i + 1, "action": s.get("action"), "status": "skipped", "detail": "Not run after an earlier failure"}
                           for i, s in enumerate((workflow.steps or [])[index + 1:], start=index + 1))
            break
    run.step_results = results
    run.status = "failed" if failed else "succeeded"
    run.error = failed
    run.finished_at = datetime.now(timezone.utc)
    if not dry_run:
        workflow.last_run_at = run.finished_at
    await session.flush()
    return run


async def run_due_workflows(session: AsyncSession, now: datetime, gateway: Optional[WhatsAppGatewayClient] = None) -> int:
    """Run every enabled, scheduled workflow whose interval has elapsed. Returns how many ran."""
    from datetime import timedelta

    rows = (await session.execute(
        select(AgentWorkflow).where(AgentWorkflow.enabled.is_(True), AgentWorkflow.interval_minutes.is_not(None))
    )).scalars().all()
    ran = 0
    for wf in rows:
        last = wf.last_run_at
        if last is not None and last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        if last is None or now - last >= timedelta(minutes=wf.interval_minutes):
            await run_workflow(session, wf, dry_run=False, actor="scheduler", gateway=gateway)
            ran += 1
    return ran
