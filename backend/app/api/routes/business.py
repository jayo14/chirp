from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.pagination import page_result
from backend.app.core.database import get_db
from backend.app.core.security import require_role, verify_admin_auth
from backend.app.models.business import AgentRun, AgentWorkflow, BillingTransaction, Partner, PartnerOrder, Subscription
from backend.app.services.admin_audit_service import actor_from_request, record_admin_event
from backend.app.services.agent_runner import ACTIONS, run_workflow
from backend.app.services.rate_limit_service import configured_rate_limit
from backend.app.models.wallet import WalletEntry
from backend.app.services import printing_service, wallet_service
from backend.app.models.print_request import PrintRequest

router = APIRouter(
    prefix="/api/v1/admin",
    tags=["Partners, billing and agents"],
    dependencies=[Depends(verify_admin_auth), Depends(configured_rate_limit("admin_api"))],
)
admin_only = [Depends(require_role("admin"))]
Range = Query("30d", alias="range", pattern="^(24h|7d|30d)$")


def _utc(value: Optional[datetime]) -> Optional[datetime]:
    return value.replace(tzinfo=timezone.utc) if value is not None and value.tzinfo is None else value


def _iso(value: Optional[datetime]) -> Optional[str]:
    value = _utc(value)
    return value.isoformat() if value else None


def _clean(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    return value or None


@asynccontextmanager
async def unique_guard(db: AsyncSession, message: str):
    """Turn a unique-constraint violation anywhere in the block into a clean 409."""
    try:
        yield
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, message) from None


# ---------------------------------------------------------------- partners
class PartnerIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    contact_name: Optional[str] = Field(default=None, max_length=200)
    email: Optional[str] = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = Field(default=None, max_length=2000)


class PartnerPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    contact_name: Optional[str] = Field(default=None, max_length=200)
    email: Optional[str] = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[Literal["active", "inactive"]] = None


def partner_out(p: Partner, order_count: int = 0) -> dict:
    return {"id": p.id, "name": p.name, "contact_name": p.contact_name, "email": p.email, "phone": p.phone,
            "notes": p.notes, "status": p.status, "order_count": order_count, "created_at": _iso(p.created_at)}


@router.get("/partners")
async def list_partners(search: Optional[str] = Query(None, max_length=100), page: int = Query(1, ge=1),
                        page_size: int = Query(25, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    query = select(Partner)
    if search:
        query = query.where(Partner.name.ilike(f"%{search.strip()}%"))
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await db.execute(query.order_by(Partner.name).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    counts = dict((await db.execute(select(PartnerOrder.partner_id, func.count()).group_by(PartnerOrder.partner_id))).all())
    return page_result([partner_out(p, counts.get(p.id, 0)) for p in rows], total, page, page_size)


@router.post("/partners", status_code=201, dependencies=admin_only)
async def create_partner(body: PartnerIn, request: Request, db: AsyncSession = Depends(get_db)):
    partner = Partner(name=body.name.strip(), contact_name=_clean(body.contact_name), email=_clean(body.email),
                      phone=_clean(body.phone), notes=_clean(body.notes))
    db.add(partner)
    async with unique_guard(db, "A partner with this name already exists"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action="partner.created", entity_type="partner", entity_id=partner.id)
        await db.commit()
    return partner_out(partner)


@router.patch("/partners/{partner_id}", dependencies=admin_only)
async def update_partner(partner_id: str, body: PartnerPatch, request: Request, db: AsyncSession = Depends(get_db)):
    partner = await db.get(Partner, partner_id)
    if partner is None:
        raise HTTPException(404, "Partner not found")
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(partner, field, value.strip() if isinstance(value, str) and field != "status" else value)
    async with unique_guard(db, "A partner with this name already exists"):
        await record_admin_event(db, actor=actor_from_request(request), action="partner.updated", entity_type="partner", entity_id=partner.id,
                                 details={"fields": sorted(body.model_dump(exclude_unset=True))})
        await db.commit()
    return partner_out(partner)


# ------------------------------------------------------------ partner orders
ORDER_TRANSITIONS = {"requested": {"confirmed", "cancelled"}, "confirmed": {"fulfilled", "cancelled"}, "fulfilled": set(), "cancelled": set()}


class OrderIn(BaseModel):
    partner_id: str
    reference: str = Field(min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    amount_minor: int = Field(ge=0, le=10**12)


class OrderTransition(BaseModel):
    status: Literal["confirmed", "fulfilled", "cancelled"]
    reason: Optional[str] = Field(default=None, max_length=500)


def order_out(o: PartnerOrder) -> dict:
    return {"id": o.id, "partner_id": o.partner_id, "partner": o.partner.name if o.partner else None, "reference": o.reference,
            "description": o.description, "amount_minor": o.amount_minor, "currency": o.currency, "status": o.status,
            "allowed_next": sorted(ORDER_TRANSITIONS.get(o.status, set())), "confirmed_at": _iso(o.confirmed_at),
            "fulfilled_at": _iso(o.fulfilled_at), "cancelled_at": _iso(o.cancelled_at), "cancel_reason": o.cancel_reason,
            "created_at": _iso(o.created_at)}


@router.get("/partner-orders")
async def list_orders(status: Optional[str] = Query(None, pattern="^(requested|confirmed|fulfilled|cancelled)$"),
                      partner_id: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
                      db: AsyncSession = Depends(get_db)):
    query = select(PartnerOrder)
    if status:
        query = query.where(PartnerOrder.status == status)
    if partner_id:
        query = query.where(PartnerOrder.partner_id == partner_id)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await db.execute(query.order_by(PartnerOrder.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).scalars().unique().all()
    return page_result([order_out(o) for o in rows], total, page, page_size)


@router.post("/partner-orders", status_code=201, dependencies=admin_only)
async def create_order(body: OrderIn, request: Request, db: AsyncSession = Depends(get_db)):
    partner = await db.get(Partner, body.partner_id)
    if partner is None:
        raise HTTPException(404, "Partner not found")
    if partner.status != "active":
        raise HTTPException(409, "Orders cannot be placed with an inactive partner")
    order = PartnerOrder(partner_id=partner.id, reference=body.reference.strip(), description=_clean(body.description), amount_minor=body.amount_minor)
    db.add(order)
    async with unique_guard(db, "An order with this reference already exists"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action="partner_order.created", entity_type="partner_order", entity_id=order.id)
        await db.commit()
    await db.refresh(order)
    return order_out(order)


@router.post("/partner-orders/{order_id}/transition", dependencies=admin_only)
async def transition_order(order_id: str, body: OrderTransition, request: Request, db: AsyncSession = Depends(get_db)):
    order = await db.get(PartnerOrder, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    if body.status not in ORDER_TRANSITIONS[order.status]:
        raise HTTPException(409, f"An order that is {order.status} cannot become {body.status}")
    if body.status == "cancelled" and not _clean(body.reason):
        raise HTTPException(422, "A reason is required to cancel an order")
    now = datetime.now(timezone.utc)
    previous = order.status
    order.status = body.status
    if body.status == "confirmed":
        order.confirmed_at = now
    elif body.status == "fulfilled":
        order.fulfilled_at = now
    else:
        order.cancelled_at, order.cancel_reason = now, _clean(body.reason)
    await record_admin_event(db, actor=actor_from_request(request), action=f"partner_order.{body.status}", entity_type="partner_order",
                             entity_id=order.id, details={"from": previous})
    await db.commit()
    return order_out(order)


# ------------------------------------------------------------------ billing
class TransactionIn(BaseModel):
    kind: Literal["payment", "refund"]
    amount_minor: int = Field(gt=0, le=10**12)
    customer: Optional[str] = Field(default=None, max_length=200)
    reference: Optional[str] = Field(default=None, max_length=120)
    reason: str = Field(min_length=3, max_length=500)
    related_id: Optional[str] = None


def txn_out(t: BillingTransaction) -> dict:
    return {"id": t.id, "kind": t.kind, "amount_minor": t.amount_minor, "currency": t.currency, "customer": t.customer,
            "reference": t.reference, "reason": t.reason, "related_id": t.related_id, "subscription_id": t.subscription_id,
            "created_by": t.created_by, "created_at": _iso(t.created_at)}


async def refunded_total(db: AsyncSession, payment_id: str) -> int:
    return int((await db.execute(select(func.coalesce(func.sum(BillingTransaction.amount_minor), 0)).where(
        BillingTransaction.kind == "refund", BillingTransaction.related_id == payment_id))).scalar_one())


@router.get("/billing/transactions")
async def list_transactions(kind: Optional[Literal["payment", "refund"]] = None, page: int = Query(1, ge=1),
                            page_size: int = Query(25, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    query = select(BillingTransaction)
    if kind:
        query = query.where(BillingTransaction.kind == kind)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await db.execute(query.order_by(BillingTransaction.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return page_result([txn_out(t) for t in rows], total, page, page_size)


@router.post("/billing/transactions", status_code=201, dependencies=admin_only)
async def record_transaction(body: TransactionIn, request: Request, db: AsyncSession = Depends(get_db)):
    related = None
    if body.kind == "refund":
        if not body.related_id:
            raise HTTPException(422, "A refund must reference the payment it reduces")
        related = await db.get(BillingTransaction, body.related_id)
        if related is None or related.kind != "payment":
            raise HTTPException(404, "Referenced payment not found")
        remaining = related.amount_minor - await refunded_total(db, related.id)
        if body.amount_minor > remaining:
            raise HTTPException(409, f"Refund exceeds the refundable balance of {remaining} kobo")
    elif body.related_id:
        raise HTTPException(422, "Only refunds can reference another transaction")
    txn = BillingTransaction(kind=body.kind, amount_minor=body.amount_minor, customer=_clean(body.customer) or (related.customer if related else None),
                             reference=_clean(body.reference), reason=body.reason.strip(), related_id=body.related_id,
                             created_by=actor_from_request(request))
    db.add(txn)
    async with unique_guard(db, "A transaction with this reference already exists"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action=f"billing.{body.kind}_recorded", entity_type="billing_transaction",
                                 entity_id=txn.id, details={"amount_minor": body.amount_minor})
        await db.commit()
    return txn_out(txn)


@router.get("/billing/summary")
async def billing_overview(metric_range: str = Range, db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    hours = {"24h": 24, "7d": 168, "30d": 720}[metric_range]
    since = now - timedelta(hours=hours)
    rows = (await db.execute(select(BillingTransaction).where(BillingTransaction.created_at >= since).order_by(BillingTransaction.created_at))).scalars().all()
    interval = timedelta(hours=1) if metric_range == "24h" else timedelta(days=1)
    count = 24 if metric_range == "24h" else (7 if metric_range == "7d" else 30)
    current = now.replace(minute=0, second=0, microsecond=0) if metric_range == "24h" else now.replace(hour=0, minute=0, second=0, microsecond=0)
    start = current - interval * (count - 1)
    buckets, payments, refunds = [0] * count, 0, 0
    for t in rows:
        index = int((_utc(t.created_at) - start).total_seconds() // interval.total_seconds())
        signed = t.amount_minor if t.kind == "payment" else -t.amount_minor
        if 0 <= index < count:
            buckets[index] += signed
        payments += t.amount_minor if t.kind == "payment" else 0
        refunds += t.amount_minor if t.kind == "refund" else 0
    active = int((await db.execute(select(func.count()).select_from(Subscription).where(Subscription.status == "active"))).scalar_one())
    mrr_rows = (await db.execute(select(Subscription.amount_minor, Subscription.interval).where(Subscription.status == "active"))).all()
    per_month = {"monthly": 1, "termly": 4, "yearly": 12}
    mrr = sum(a // per_month[i] for a, i in mrr_rows)
    return {"range": metric_range, "currency": "NGN", "payments_minor": payments, "refunds_minor": refunds, "net_minor": payments - refunds,
            "transaction_count": len(rows), "active_subscriptions": active, "monthly_recurring_minor": mrr,
            "trend": [{"timestamp": (start + interval * i).isoformat(), "amount_minor": v} for i, v in enumerate(buckets)]}


# ------------------------------------------------------------ subscriptions
PERIOD_DAYS = {"monthly": 30, "termly": 120, "yearly": 365}
SUB_TRANSITIONS = {"active": {"paused", "cancelled"}, "paused": {"active", "cancelled"}, "cancelled": set()}


class SubscriptionIn(BaseModel):
    customer: str = Field(min_length=2, max_length=200)
    plan: str = Field(min_length=1, max_length=120)
    amount_minor: int = Field(ge=0, le=10**12)
    interval: Literal["monthly", "termly", "yearly"] = "monthly"


class SubscriptionTransition(BaseModel):
    status: Literal["active", "paused", "cancelled"]


def sub_out(s: Subscription) -> dict:
    return {"id": s.id, "customer": s.customer, "plan": s.plan, "amount_minor": s.amount_minor, "currency": s.currency,
            "interval": s.interval, "status": s.status, "allowed_next": sorted(SUB_TRANSITIONS[s.status]),
            "current_period_end": _iso(s.current_period_end), "cancelled_at": _iso(s.cancelled_at), "created_at": _iso(s.created_at)}


@router.get("/subscriptions")
async def list_subscriptions(status: Optional[Literal["active", "paused", "cancelled"]] = None, page: int = Query(1, ge=1),
                             page_size: int = Query(25, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    query = select(Subscription)
    if status:
        query = query.where(Subscription.status == status)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await db.execute(query.order_by(Subscription.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return page_result([sub_out(s) for s in rows], total, page, page_size)


@router.post("/subscriptions", status_code=201, dependencies=admin_only)
async def create_subscription(body: SubscriptionIn, request: Request, db: AsyncSession = Depends(get_db)):
    sub = Subscription(customer=body.customer.strip(), plan=body.plan.strip(), amount_minor=body.amount_minor, interval=body.interval,
                       current_period_end=datetime.now(timezone.utc) + timedelta(days=PERIOD_DAYS[body.interval]))
    db.add(sub)
    async with unique_guard(db, "A subscription could not be saved"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action="subscription.created", entity_type="subscription", entity_id=sub.id)
        await db.commit()
    return sub_out(sub)


@router.post("/subscriptions/{sub_id}/transition", dependencies=admin_only)
async def transition_subscription(sub_id: str, body: SubscriptionTransition, request: Request, db: AsyncSession = Depends(get_db)):
    sub = await db.get(Subscription, sub_id)
    if sub is None:
        raise HTTPException(404, "Subscription not found")
    if body.status not in SUB_TRANSITIONS[sub.status]:
        raise HTTPException(409, f"A {sub.status} subscription cannot become {body.status}")
    previous, sub.status = sub.status, body.status
    if body.status == "cancelled":
        sub.cancelled_at = datetime.now(timezone.utc)
    await record_admin_event(db, actor=actor_from_request(request), action=f"subscription.{body.status}", entity_type="subscription",
                             entity_id=sub.id, details={"from": previous})
    await db.commit()
    return sub_out(sub)


class RenewIn(BaseModel):
    reference: Optional[str] = Field(default=None, max_length=120)


@router.post("/subscriptions/{sub_id}/renew", dependencies=admin_only)
async def renew_subscription(sub_id: str, body: RenewIn, request: Request, db: AsyncSession = Depends(get_db)):
    """Record the renewal payment in the ledger and extend the paid period in one transaction."""
    sub = await db.get(Subscription, sub_id)
    if sub is None:
        raise HTTPException(404, "Subscription not found")
    if sub.status != "active":
        raise HTTPException(409, "Only active subscriptions can be renewed")
    if sub.amount_minor <= 0:
        raise HTTPException(409, "A free subscription has no payment to record; set the plan amount first")
    base = max(_utc(sub.current_period_end), datetime.now(timezone.utc))
    sub.current_period_end = base + timedelta(days=PERIOD_DAYS[sub.interval])
    db.add(BillingTransaction(kind="payment", amount_minor=sub.amount_minor, customer=sub.customer, reference=_clean(body.reference),
                              reason=f"Renewal of {sub.plan} ({sub.interval})", subscription_id=sub.id, created_by=actor_from_request(request)))
    async with unique_guard(db, "A transaction with this reference already exists"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action="subscription.renewed", entity_type="subscription", entity_id=sub.id)
        await db.commit()
    return sub_out(sub)


# ----------------------------------------------------------------- agents
class StepIn(BaseModel):
    action: str

    @field_validator("action")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in ACTIONS:
            raise ValueError(f"Unknown action '{v}'")
        return v


class WorkflowIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    steps: List[StepIn] = Field(min_length=1, max_length=20)
    enabled: bool = True
    interval_minutes: Optional[int] = Field(default=None, ge=5, le=10080)


class WorkflowPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    steps: Optional[List[StepIn]] = Field(default=None, min_length=1, max_length=20)
    enabled: Optional[bool] = None
    interval_minutes: Optional[int] = Field(default=None, ge=5, le=10080)


class PlanIn(BaseModel):
    goal: str = Field(min_length=5, max_length=500)


class RunIn(BaseModel):
    dry_run: bool = True


def workflow_out(w: AgentWorkflow) -> dict:
    return {"id": w.id, "name": w.name, "description": w.description, "steps": w.steps or [], "enabled": w.enabled, "interval_minutes": w.interval_minutes,
            "last_run_at": _iso(w.last_run_at), "created_at": _iso(w.created_at)}


def run_out(r: AgentRun, name: Optional[str] = None) -> dict:
    return {"id": r.id, "workflow_id": r.workflow_id, "workflow": name, "status": r.status, "dry_run": r.dry_run, "triggered_by": r.triggered_by,
            "started_at": _iso(r.started_at), "finished_at": _iso(r.finished_at), "step_results": r.step_results or [], "error": r.error}


@router.get("/agent/actions")
async def agent_actions():
    return [{"action": k, "description": v[0]} for k, v in ACTIONS.items()]


@router.post("/agent/plan", dependencies=admin_only)
async def plan_agent_workflow(body: PlanIn):
    """Ask the AI to propose steps for a goal. Nothing is saved or run: an admin reviews and creates the workflow."""
    from backend.app.integrations.ai.factory import get_ai_provider

    catalogue = {k: v[0] for k, v in ACTIONS.items()}
    try:
        steps = await get_ai_provider().plan_workflow(body.goal, catalogue)
    except Exception:
        raise HTTPException(503, "The AI planner is unavailable right now; build the workflow manually")
    return {"goal": body.goal, "steps": [{"action": a, "description": catalogue[a]} for a in steps]}


@router.get("/agent/workflows")
async def list_workflows(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(AgentWorkflow).order_by(AgentWorkflow.name))).scalars().all()
    return [workflow_out(w) for w in rows]


@router.post("/agent/workflows", status_code=201, dependencies=admin_only)
async def create_workflow(body: WorkflowIn, request: Request, db: AsyncSession = Depends(get_db)):
    wf = AgentWorkflow(name=body.name.strip(), description=_clean(body.description), steps=[{"action": s.action} for s in body.steps], enabled=body.enabled,
                       interval_minutes=body.interval_minutes)
    db.add(wf)
    async with unique_guard(db, "A workflow with this name already exists"):
        await db.flush()
        await record_admin_event(db, actor=actor_from_request(request), action="agent.workflow_created", entity_type="agent_workflow", entity_id=wf.id)
        await db.commit()
    return workflow_out(wf)


@router.patch("/agent/workflows/{wf_id}", dependencies=admin_only)
async def update_workflow(wf_id: str, body: WorkflowPatch, request: Request, db: AsyncSession = Depends(get_db)):
    wf = await db.get(AgentWorkflow, wf_id)
    if wf is None:
        raise HTTPException(404, "Workflow not found")
    data: dict[str, Any] = body.model_dump(exclude_unset=True)
    if "steps" in data and data["steps"] is not None:
        wf.steps = [{"action": s["action"]} for s in data["steps"]]
    for field in ("name", "description", "enabled"):
        if field in data and data[field] is not None:
            setattr(wf, field, data[field].strip() if isinstance(data[field], str) else data[field])
    if "interval_minutes" in data:  # null is meaningful: switch back to manual-only
        wf.interval_minutes = data["interval_minutes"]
    async with unique_guard(db, "A workflow with this name already exists"):
        await record_admin_event(db, actor=actor_from_request(request), action="agent.workflow_updated", entity_type="agent_workflow", entity_id=wf.id)
        await db.commit()
    return workflow_out(wf)


@router.delete("/agent/workflows/{wf_id}", dependencies=[Depends(require_role("super_admin"))])
async def delete_workflow(wf_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    wf = await db.get(AgentWorkflow, wf_id)
    if wf is None:
        raise HTTPException(404, "Workflow not found")
    await db.delete(wf)
    await record_admin_event(db, actor=actor_from_request(request), action="agent.workflow_deleted", entity_type="agent_workflow", entity_id=wf_id)
    await db.commit()
    return {"deleted": True}


def get_gateway():
    from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient

    return WhatsAppGatewayClient()


@router.post("/agent/workflows/{wf_id}/run", dependencies=admin_only)
async def run_agent_workflow(wf_id: str, body: RunIn, request: Request, db: AsyncSession = Depends(get_db), gateway=Depends(get_gateway)):
    wf = await db.get(AgentWorkflow, wf_id)
    if wf is None:
        raise HTTPException(404, "Workflow not found")
    if not body.dry_run and not wf.enabled:
        raise HTTPException(409, "This workflow is disabled; enable it or run a dry run")
    run = await run_workflow(db, wf, dry_run=body.dry_run, actor=actor_from_request(request), gateway=gateway)
    await record_admin_event(db, actor=actor_from_request(request), action="agent.workflow_run", entity_type="agent_workflow", entity_id=wf.id,
                             details={"dry_run": body.dry_run, "status": run.status})
    await db.commit()
    return run_out(run, wf.name)


@router.get("/agent/runs")
async def list_runs(workflow_id: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    query = select(AgentRun, AgentWorkflow.name).join(AgentWorkflow, AgentWorkflow.id == AgentRun.workflow_id)
    if workflow_id:
        query = query.where(AgentRun.workflow_id == workflow_id)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await db.execute(query.order_by(AgentRun.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).all()
    return page_result([run_out(r, n) for r, n in rows], total, page, page_size)


# ---- Student wallets ---------------------------------------------------------------------------------------------

class TopUp(BaseModel):
    phone: str = Field(min_length=7, max_length=40)
    amount_naira: int = Field(gt=0, le=10_000_000)
    reference: str = Field(min_length=3, max_length=120)  # the bank transfer's reference
    note: Optional[str] = Field(None, max_length=200)


@router.get("/wallets")
async def list_wallets(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(WalletEntry.student, func.sum(WalletEntry.amount_minor), func.max(WalletEntry.created_at))
            .group_by(WalletEntry.student).order_by(func.max(WalletEntry.created_at).desc()).limit(200))).all()
    return [{"student": student, "balance_minor": int(total), "last_activity": _iso(last)} for student, total, last in rows]


@router.post("/wallets/credit", status_code=201, dependencies=admin_only)
async def credit_wallet(body: TopUp, request: Request, db: AsyncSession = Depends(get_db)):
    """Record money an admin has already received. Chirp does not collect or verify it."""
    student = wallet_service.student_key(body.phone)
    actor = actor_from_request(request)
    async with unique_guard(db, "That reference has already been credited"):
        db.add(WalletEntry(student=student, kind="topup", amount_minor=body.amount_naira * 100,
                           reference=f"topup:{body.reference.strip()}", note=_clean(body.note) or "Top-up", created_by=actor))
        await db.flush()
    await record_admin_event(db, actor=actor, action="wallet.credited", entity_type="wallet", entity_id=student,
                             details={"amount_naira": body.amount_naira, "reference": body.reference})
    await db.commit()
    return {"student": student, "balance_minor": await wallet_service.balance(db, student)}


# ---- Print requests ----------------------------------------------------------------------------------------------

def print_out(r: PrintRequest) -> dict:
    return {"id": r.id, "code": r.code, "student": r.student, "file_name": r.file_name, "pages": r.pages, "copies": r.copies,
            "price_minor": r.price_minor, "status": r.status, "allowed_next": list(printing_service.NEXT.get(r.status, ())),
            "created_at": _iso(r.created_at)}


@router.get("/print-requests")
async def list_print_requests(status: Optional[str] = Query(None, max_length=12), db: AsyncSession = Depends(get_db)):
    query = select(PrintRequest).where(PrintRequest.status != "quoted")
    if status:
        query = query.where(PrintRequest.status == status)
    rows = (await db.execute(query.order_by(PrintRequest.created_at.desc()).limit(200))).scalars().all()
    return [print_out(r) for r in rows]


@router.get("/print-requests/{request_id}/file")
async def download_print_file(request_id: str, db: AsyncSession = Depends(get_db)):
    from fastapi.responses import Response
    from backend.app.integrations.storage.factory import get_storage_provider

    row = await db.get(PrintRequest, request_id)
    if row is None:
        raise HTTPException(404, "Print request not found")
    data = await get_storage_provider().read_file(row.storage_path)
    if data is None:
        raise HTTPException(404, "The stored file is missing")
    name = "".join(c if c.isalnum() or c in "._- " else "_" for c in row.file_name)[:120] or "print"
    return Response(content=data, media_type=row.mime_type or "application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})


class PrintStatus(BaseModel):
    status: Literal["printing", "ready", "delivered", "cancelled"]


@router.post("/print-requests/{request_id}/status", dependencies=admin_only)
async def set_print_status(request_id: str, body: PrintStatus, request: Request, db: AsyncSession = Depends(get_db), gateway=Depends(get_gateway)):
    row = await db.get(PrintRequest, request_id)
    if row is None:
        raise HTTPException(404, "Print request not found")
    try:
        await printing_service.set_status(db, gateway, row, body.status)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    await record_admin_event(db, actor=actor_from_request(request), action=f"print.{body.status}", entity_type="print_request", entity_id=row.id)
    await db.commit()
    return print_out(row)
