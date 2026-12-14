from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.notification import NotificationType, ScheduledNotification
from backend.app.services.agent_runner import ACTIONS, ActionContext


class FakeGateway:
    def __init__(self):
        self.sent = []

    async def send_text(self, to, text, **_):
        self.sent.append((to, text))
        return {"success": True}


def make(code, hours, status=AssignmentStatus.PUBLISHED, unclear=False):
    return Assignment(course_code=code, title=f"{code} work", description="d", status=status,
                      deadline_at=datetime.now(timezone.utc) + timedelta(hours=hours), deadline_clarification_needed=unclear,
                      target_group_jid="g1@g.us")


@pytest.mark.asyncio
async def test_deadline_reminders_only_for_work_due_soon_without_one(test_session):
    soon, later, covered = make("CSC1", 5), make("CSC2", 72), make("CSC3", 6)
    test_session.add_all([soon, later, covered])
    await test_session.flush()
    test_session.add(ScheduledNotification(assignment_id=covered.id, notification_type=NotificationType.REMINDER_24H,
                                           target_jid="g1@g.us", scheduled_for=datetime.now(timezone.utc)))
    await test_session.flush()
    fn = ACTIONS["send_deadline_reminders"][1]

    dry = await fn(ActionContext(test_session, True, FakeGateway()))
    assert "Would queue 1 reminder" in dry
    live = await fn(ActionContext(test_session, False, FakeGateway()))
    assert "Queued 1 reminder" in live
    again = await fn(ActionContext(test_session, False, FakeGateway()))  # idempotent
    assert "Queued 0 reminder" in again
    queued = (await test_session.execute(select(ScheduledNotification).where(ScheduledNotification.assignment_id == soon.id))).scalars().all()
    assert len(queued) == 1 and queued[0].target_jid == "g1@g.us"


@pytest.mark.asyncio
async def test_chase_unclear_deadlines_messages_admins(test_session, monkeypatch):
    from backend.app.core.config import settings
    monkeypatch.setattr(type(settings), "admin_jid_list", property(lambda self: ["2348000000001@s.whatsapp.net"]), raising=False)
    test_session.add_all([make("CSC9", 24, status=AssignmentStatus.PENDING_REVIEW, unclear=True), make("CSC8", 24)])
    await test_session.flush()
    gw = FakeGateway()
    fn = ACTIONS["chase_unclear_deadlines"][1]
    assert "Would ask" in await fn(ActionContext(test_session, True, gw)) and gw.sent == []
    assert "Asked 1 of 1" in await fn(ActionContext(test_session, False, gw))
    assert "CSC9" in gw.sent[0][1] and "CSC8" not in gw.sent[0][1]
