from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from backend.app.api.routes.business import get_gateway
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.notification import NotificationStatus, NotificationType, ScheduledNotification
from backend.app.repositories.assignment_repo import AssignmentRepository

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}
B = "/api/v1/admin"


@pytest.fixture
async def client(test_session):
    async def override_db():
        yield test_session

    gateway = MagicMock()
    gateway.send_text = AsyncMock(return_value={"success": True})
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_gateway] = lambda: gateway
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test", headers=H) as c:
        c.gateway = gateway
        yield c
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_partner_order_lifecycle_and_rules(client):
    p = (await client.post(f"{B}/partners", json={"name": "Print Hub", "email": "hub@example.com"})).json()
    assert (await client.post(f"{B}/partners", json={"name": "Print Hub"})).status_code == 409
    assert (await client.post(f"{B}/partners", json={"name": "Bad", "email": "nope"})).status_code == 422

    order = (await client.post(f"{B}/partner-orders", json={"partner_id": p["id"], "reference": "PO-1", "amount_minor": 500000})).json()
    assert order["status"] == "requested" and order["allowed_next"] == ["cancelled", "confirmed"]
    assert (await client.post(f"{B}/partner-orders", json={"partner_id": p["id"], "reference": "PO-1", "amount_minor": 1})).status_code == 409
    assert (await client.post(f"{B}/partner-orders", json={"partner_id": p["id"], "reference": "PO-2", "amount_minor": -5})).status_code == 422

    oid = order["id"]
    assert (await client.post(f"{B}/partner-orders/{oid}/transition", json={"status": "fulfilled"})).status_code == 409  # cannot skip confirm
    assert (await client.post(f"{B}/partner-orders/{oid}/transition", json={"status": "confirmed"})).json()["status"] == "confirmed"
    assert (await client.post(f"{B}/partner-orders/{oid}/transition", json={"status": "cancelled"})).status_code == 422  # reason required
    done = (await client.post(f"{B}/partner-orders/{oid}/transition", json={"status": "fulfilled"})).json()
    assert done["status"] == "fulfilled" and done["fulfilled_at"] and done["allowed_next"] == []
    assert (await client.post(f"{B}/partner-orders/{oid}/transition", json={"status": "cancelled", "reason": "x"})).status_code == 409

    await client.patch(f"{B}/partners/{p['id']}", json={"status": "inactive"})
    assert (await client.post(f"{B}/partner-orders", json={"partner_id": p["id"], "reference": "PO-3", "amount_minor": 1})).status_code == 409
    listed = (await client.get(f"{B}/partners")).json()
    assert listed["items"][0]["order_count"] == 1


@pytest.mark.asyncio
async def test_billing_ledger_refund_limits_and_summary(client):
    pay = (await client.post(f"{B}/billing/transactions", json={"kind": "payment", "amount_minor": 100000, "customer": "Ada", "reference": "R1", "reason": "Term fee"})).json()
    assert (await client.post(f"{B}/billing/transactions", json={"kind": "payment", "amount_minor": 5, "reference": "R1", "reason": "dup ref"})).status_code == 409
    assert (await client.post(f"{B}/billing/transactions", json={"kind": "payment", "amount_minor": 0, "reason": "zero"})).status_code == 422
    assert (await client.post(f"{B}/billing/transactions", json={"kind": "refund", "amount_minor": 10, "reason": "no link"})).status_code == 422
    assert (await client.post(f"{B}/billing/transactions", json={"kind": "refund", "amount_minor": 60000, "reason": "partial", "related_id": pay["id"]})).status_code == 201
    over = await client.post(f"{B}/billing/transactions", json={"kind": "refund", "amount_minor": 40001, "reason": "too much", "related_id": pay["id"]})
    assert over.status_code == 409 and "40000" in over.json()["detail"]
    assert (await client.post(f"{B}/billing/transactions", json={"kind": "refund", "amount_minor": 40000, "reason": "rest", "related_id": pay["id"]})).status_code == 201

    summary = (await client.get(f"{B}/billing/summary?range=30d")).json()
    assert summary["payments_minor"] == 100000 and summary["refunds_minor"] == 100000 and summary["net_minor"] == 0
    assert sum(point["amount_minor"] for point in summary["trend"]) == 0 and summary["transaction_count"] == 3
    # The ledger is append-only: no update or delete routes exist.
    assert (await client.delete(f"{B}/billing/transactions/{pay['id']}")).status_code in (404, 405)
    assert (await client.patch(f"{B}/billing/transactions/{pay['id']}", json={})).status_code in (404, 405)


@pytest.mark.asyncio
async def test_subscription_renewal_posts_to_ledger_atomically(client):
    sub = (await client.post(f"{B}/subscriptions", json={"customer": "Lasustech CS", "plan": "Class", "amount_minor": 120000, "interval": "yearly"})).json()
    end0 = datetime.fromisoformat(sub["current_period_end"])
    renewed = (await client.post(f"{B}/subscriptions/{sub['id']}/renew", json={"reference": "REN-1"})).json()
    assert datetime.fromisoformat(renewed["current_period_end"]) - end0 == timedelta(days=365)
    txns = (await client.get(f"{B}/billing/transactions")).json()["items"]
    assert len(txns) == 1 and txns[0]["amount_minor"] == 120000 and txns[0]["subscription_id"] == sub["id"]
    assert (await client.post(f"{B}/subscriptions/{sub['id']}/renew", json={"reference": "REN-1"})).status_code == 409
    assert (await client.get(f"{B}/billing/summary")).json()["monthly_recurring_minor"] == 10000

    assert (await client.post(f"{B}/subscriptions/{sub['id']}/transition", json={"status": "paused"})).json()["status"] == "paused"
    assert (await client.post(f"{B}/subscriptions/{sub['id']}/renew", json={})).status_code == 409  # paused cannot renew
    assert (await client.post(f"{B}/subscriptions/{sub['id']}/transition", json={"status": "cancelled"})).json()["cancelled_at"]
    assert (await client.post(f"{B}/subscriptions/{sub['id']}/transition", json={"status": "active"})).status_code == 409

    free = (await client.post(f"{B}/subscriptions", json={"customer": "Free", "plan": "Free", "amount_minor": 0})).json()
    assert (await client.post(f"{B}/subscriptions/{free['id']}/renew", json={})).status_code == 409


@pytest.mark.asyncio
async def test_agent_workflow_dry_run_then_real_run(client, test_session):
    repo = AssignmentRepository(test_session)
    past = datetime.now(timezone.utc) - timedelta(days=1)
    a = await repo.create_assignment(course_code="CSC 101", course_title=None, title="Late", description="d", questions=[], deadline_at=past,
                                     deadline_clarification_needed=False, submission_instructions=None, status=AssignmentStatus.PUBLISHED)
    failed = ScheduledNotification(notification_type=NotificationType.REMINDER_24H, target_jid="x@g.us", scheduled_for=past,
                                   status=NotificationStatus.FAILED, assignment_id=a.id)
    test_session.add(failed)
    await test_session.commit()

    assert (await client.post(f"{B}/agent/workflows", json={"name": "Bad", "steps": [{"action": "rm_rf"}]})).status_code == 422
    wf = (await client.post(f"{B}/agent/workflows", json={"name": "Nightly", "steps": [{"action": "mark_overdue_assignments"}, {"action": "retry_failed_notifications"}]})).json()
    assert (await client.post(f"{B}/agent/workflows", json={"name": "Nightly", "steps": [{"action": "queue_weekly_digest"}]})).status_code == 409

    dry = (await client.post(f"{B}/agent/workflows/{wf['id']}/run", json={"dry_run": True})).json()
    assert dry["status"] == "succeeded" and dry["dry_run"] and "Would mark 1" in dry["step_results"][0]["detail"]
    await test_session.refresh(failed)
    await test_session.refresh(a)
    assert failed.status == NotificationStatus.FAILED and a.status == AssignmentStatus.PUBLISHED  # nothing changed

    real = (await client.post(f"{B}/agent/workflows/{wf['id']}/run", json={"dry_run": False})).json()
    assert real["status"] == "succeeded" and [s["status"] for s in real["step_results"]] == ["succeeded", "succeeded"]
    await test_session.refresh(failed)
    await test_session.refresh(a)
    assert failed.status == NotificationStatus.PENDING and a.status == AssignmentStatus.OVERDUE
    assert (await client.get(f"{B}/agent/workflows")).json()[0]["last_run_at"]
    assert len((await client.get(f"{B}/agent/runs")).json()["items"]) == 2

    await client.patch(f"{B}/agent/workflows/{wf['id']}", json={"enabled": False})
    assert (await client.post(f"{B}/agent/workflows/{wf['id']}/run", json={"dry_run": False})).status_code == 409
    assert (await client.post(f"{B}/agent/workflows/{wf['id']}/run", json={"dry_run": True})).status_code == 200


@pytest.mark.asyncio
async def test_agent_step_failure_skips_the_rest_and_rolls_back_that_step(client, test_session):
    client.gateway.send_text = AsyncMock(return_value={"success": False})
    repo = AssignmentRepository(test_session)
    await repo.create_assignment(course_code="CSC 9", course_title=None, title="P", description="d", questions=[], deadline_at=None,
                                 deadline_clarification_needed=False, submission_instructions=None, status=AssignmentStatus.PENDING_REVIEW)
    await test_session.commit()
    wf = (await client.post(f"{B}/agent/workflows", json={"name": "Remind", "steps": [{"action": "remind_admins_pending_review"}, {"action": "queue_weekly_digest"}]})).json()
    run = (await client.post(f"{B}/agent/workflows/{wf['id']}/run", json={"dry_run": False})).json()
    assert run["status"] == "failed" and run["error"]
    assert [s["status"] for s in run["step_results"]] == ["failed", "skipped"]
    queued = (await test_session.execute(select(ScheduledNotification).where(ScheduledNotification.notification_type == NotificationType.WEEKLY_DIGEST))).scalars().all()
    assert queued == []


@pytest.mark.asyncio
async def test_moderators_cannot_write_business_records(test_session, client):
    from backend.app.models.admin import Administrator

    test_session.add(Administrator(phone_or_jid="m@s.whatsapp.net", name="Mod", role="moderator"))
    await test_session.commit()
    res = await client.post(f"{B}/partners", json={"name": "Nope Ltd"}, headers={"X-Admin-Actor": "Mod"})
    assert res.status_code == 403
    assert (await client.get(f"{B}/partners", headers={"X-Admin-Actor": "Mod"})).status_code == 200


@pytest.mark.asyncio
async def test_scheduled_workflow_runs_only_when_due(client, test_session):
    from backend.app.services.agent_runner import run_due_workflows

    assert (await client.post(f"{B}/agent/workflows", json={"name": "Too fast", "steps": [{"action": "mark_overdue_assignments"}], "interval_minutes": 1})).status_code == 422
    wf = (await client.post(f"{B}/agent/workflows", json={"name": "Hourly", "steps": [{"action": "mark_overdue_assignments"}], "interval_minutes": 60})).json()
    assert wf["interval_minutes"] == 60
    await client.post(f"{B}/agent/workflows", json={"name": "Manual", "steps": [{"action": "mark_overdue_assignments"}]})

    now = datetime.now(timezone.utc)
    assert await run_due_workflows(test_session, now) == 1          # never run before
    assert await run_due_workflows(test_session, now + timedelta(minutes=30)) == 0
    assert await run_due_workflows(test_session, now + timedelta(minutes=61)) == 1
    runs = (await client.get(f"{B}/agent/runs")).json()["items"]
    assert {r["triggered_by"] for r in runs} == {"scheduler"}

    cleared = (await client.patch(f"{B}/agent/workflows/{wf['id']}", json={"interval_minutes": None})).json()
    assert cleared["interval_minutes"] is None


@pytest.mark.asyncio
async def test_ai_plan_is_validated_against_action_registry(client, monkeypatch):
    from backend.app.integrations.ai.planning import parse_plan

    actions = {"queue_weekly_digest": "x", "mark_overdue_assignments": "y"}
    assert parse_plan('{"steps": ["rm_rf", "queue_weekly_digest", "queue_weekly_digest"]}', actions) == ["queue_weekly_digest"]

    class Planner:
        async def plan_workflow(self, goal, acts):
            return ["queue_weekly_digest"]

    monkeypatch.setattr("backend.app.integrations.ai.factory.get_ai_provider", lambda: Planner())
    res = (await client.post(f"{B}/agent/plan", json={"goal": "send the weekly summary"})).json()
    assert [s["action"] for s in res["steps"]] == ["queue_weekly_digest"]

    class Down:
        async def plan_workflow(self, goal, acts):
            raise RuntimeError("x")

    monkeypatch.setattr("backend.app.integrations.ai.factory.get_ai_provider", lambda: Down())
    assert (await client.post(f"{B}/agent/plan", json={"goal": "send the weekly summary"})).status_code == 503
