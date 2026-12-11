import csv
import io
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi import Header
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import String, case, or_, select, func, desc, asc, union_all, literal, delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.pagination import page_result
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth, require_role
from backend.app.models.admin_resource import AdminResource
from backend.app.models.admin import Administrator
from backend.app.models.ai_usage import AIUsageLog
from backend.app.models.assignment import Assignment
from backend.app.models.audit import AdminAuditEvent, AssignmentAuditLog
from backend.app.models.notification import ScheduledNotification
from backend.app.models.admin_presence import AdminPresence
from backend.app.services.admin_audit_service import actor_from_request, record_admin_event
from backend.app.services.rate_limit_service import configured_rate_limit

router = APIRouter(prefix="/api/v1/admin", tags=["Admin resources"], dependencies=[Depends(verify_admin_auth), Depends(configured_rate_limit("admin_api"))])

RESOURCE_KINDS = {
    "classes", "whatsapp_templates", "whatsapp_webhooks",
    "ai_pricing", "ai_prompts", "ai_provider_order", "agent_workflows", "partner_orders",
    "partners", "billing_payments", "subscriptions", "feature_flags",
    "rate_limits",
}
SUPPORTED_FEATURE_FLAGS = {"whatsapp_ingestion", "weekly_digest_scheduling"}


def _clean_data(value: Any, depth: int = 0) -> Any:
    if depth > 8:
        raise HTTPException(422, "Record details are nested too deeply")
    if isinstance(value, dict):
        cleaned = {}
        for key, item in value.items():
            if not isinstance(key, str) or len(key) > 80:
                raise HTTPException(422, "Record field names must be short text")
            normalized_key = key.casefold().replace("_", "").replace("-", "")
            if normalized_key in {"secret", "password", "apikey", "accesskey", "privatekey", "token", "authorization", "credential"}:
                raise HTTPException(422, "Secrets must be stored using the write-only settings endpoint")
            cleaned[key] = _clean_data(item, depth + 1)
        return cleaned
    if isinstance(value, list):
        if len(value) > 200:
            raise HTTPException(422, "A record can contain at most 200 list items")
        return [_clean_data(item, depth + 1) for item in value]
    if isinstance(value, str):
        return value[:10000]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    raise HTTPException(422, "Record details contain an unsupported value")


class ResourceWrite(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    status: str = Field(default="active", min_length=1, max_length=48)
    data: dict[str, Any] = Field(default_factory=dict)

    @field_validator("name", "status")
    @classmethod
    def strip_values(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Value cannot be blank")
        return value


def _serialize(row: AdminResource) -> dict[str, Any]:
    return {"id": row.id, "kind": row.kind, "name": row.name, "status": row.status,
            "version": row.version, "data": row.data or {}, "created_at": row.created_at, "updated_at": row.updated_at}


def _validate_kind_data(kind: str, name: str, status_value: str, data: dict[str, Any]) -> None:
    required_fields = {
        "classes": ("course_code",),
        "whatsapp_templates": ("body",),
        "whatsapp_webhooks": ("url",),
        "ai_prompts": ("prompt_key", "content"),
        "agent_workflows": ("description",),
        "partner_orders": ("reference",),
        "billing_payments": ("amount_minor", "currency", "reason"),
        "subscriptions": ("customer", "plan"),
    }
    for field in required_fields.get(kind, ()):
        if data.get(field) in (None, ""):
            raise HTTPException(422, f"{field.replace('_', ' ').capitalize()} is required")
    if kind == "classes":
        course_code = str(data["course_code"]).strip()
        if not course_code or len(course_code) > 50:
            raise HTTPException(422, "Course code must contain 1 to 50 characters")
        data["course_code"] = course_code.upper()
    if kind == "classes" and data.get("group_jid"):
        group_jid = str(data["group_jid"]).strip()
        if not re.fullmatch(r"[0-9-]{5,40}@g\.us", group_jid):
            raise HTTPException(422, "WhatsApp group JID must be a valid group address")
        data["group_jid"] = group_jid
    if kind == "billing_payments":
        if status_value != "recorded":
            raise HTTPException(422, "Manual payment entries must begin in recorded status")
        amount_minor = data.get("amount_minor")
        if not isinstance(amount_minor, int) or isinstance(amount_minor, bool) or amount_minor <= 0:
            raise HTTPException(422, "Payment amount must be a positive integer in minor units")
        if not data.get("reason"):
            raise HTTPException(422, "A reason is required for manual payment records")
        if str(data.get("currency", "")).upper() != "NGN":
            raise HTTPException(422, "Manual payment entries must use NGN minor units")
    if kind == "ai_pricing":
        currency = data.get("currency")
        if not isinstance(currency, str) or len(currency.strip()) != 3:
            raise HTTPException(422, "A three-letter pricing currency is required")
        for field in ("input_per_million", "output_per_million"):
            value = data.get(field)
            if not isinstance(value, (int, float)) or isinstance(value, bool) or value < 0:
                raise HTTPException(422, "Input and output prices per million tokens are required")
    if kind == "rate_limits":
        if data.get("scope") not in {"admin_api", "whatsapp_webhook"}:
            raise HTTPException(422, "Choose a supported rate limit scope")
        for field in ("requests", "window_seconds"):
            value = data.get(field)
            if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
                raise HTTPException(422, "Rate limit requests and window must be positive integers")
    if kind == "feature_flags":
        if name not in SUPPORTED_FEATURE_FLAGS:
            raise HTTPException(422, "Choose a supported runtime feature flag")
        if status_value not in {"enabled", "disabled"}:
            raise HTTPException(422, "Feature flag status must be enabled or disabled")


async def _validate_class_identity(db: AsyncSession, data: dict[str, Any], status_value: str, exclude_id: str | None = None) -> None:
    if status_value != "active":
        return
    rows = (await db.execute(select(AdminResource).where(
        AdminResource.kind == "classes", AdminResource.status == "active"
    ))).scalars().all()
    course_code = str(data.get("course_code", "")).casefold()
    group_jid = str(data.get("group_jid", "")).casefold()
    for row in rows:
        if row.id == exclude_id:
            continue
        other = row.data or {}
        if course_code and str(other.get("course_code", "")).casefold() == course_code:
            raise HTTPException(409, "An active class with this course code already exists")
        if group_jid and str(other.get("group_jid", "")).casefold() == group_jid:
            raise HTTPException(409, "This WhatsApp group is already assigned to an active class")


@router.get("/resources")
async def list_resources(
    kind: str = Query(...), search: Optional[str] = None, status_filter: Optional[str] = Query(None, alias="status"),
    page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
    sort: str = Query("updated_at", pattern="^(name|status|created_at|updated_at)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    db: AsyncSession = Depends(get_db),
):
    if kind not in RESOURCE_KINDS:
        raise HTTPException(404, "This admin resource is not available")
    query = select(AdminResource).where(AdminResource.kind == kind)
    count_query = select(func.count()).select_from(AdminResource).where(AdminResource.kind == kind)
    if status_filter:
        query = query.where(AdminResource.status == status_filter)
        count_query = count_query.where(AdminResource.status == status_filter)
    if search and search.strip():
        term = f"%{search.strip()[:120]}%"
        match = or_(AdminResource.name.ilike(term), AdminResource.status.ilike(term), AdminResource.data.cast(String).ilike(term))
        query, count_query = query.where(match), count_query.where(match)
    total = int((await db.execute(count_query)).scalar_one())
    sort_column = {"name": AdminResource.name, "status": AdminResource.status,
                   "created_at": AdminResource.created_at, "updated_at": AdminResource.updated_at}[sort]
    rows = (await db.execute(query.order_by((asc if order == "asc" else desc)(sort_column), AdminResource.id)
        .offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return page_result([_serialize(row) for row in rows], total, page, page_size)


@router.post("/resources/{kind}", dependencies=[Depends(require_role("admin"))])
async def create_resource(kind: str, body: ResourceWrite, request: Request, db: AsyncSession = Depends(get_db)):
    if kind not in RESOURCE_KINDS:
        raise HTTPException(404, "This admin resource is not available")
    cleaned_data = _clean_data(body.data)
    _validate_kind_data(kind, body.name.strip(), body.status, cleaned_data)
    if kind == "classes":
        await _validate_class_identity(db, cleaned_data, body.status)
    if kind == "ai_provider_order":
        raise HTTPException(409, "Use the fallback-order endpoint to update provider precedence")
    if kind in {"ai_pricing", "ai_prompts", "feature_flags", "rate_limits"}:
        rows = (await db.execute(select(AdminResource).where(AdminResource.kind == kind))).scalars().all()
        if kind == "ai_prompts":
            logical_key = str(cleaned_data.get("prompt_key", "")).casefold()
            identity = lambda item: str((item.data or {}).get("prompt_key", "")).casefold()
        elif kind == "ai_pricing":
            logical_key = (str(cleaned_data.get("provider", "")).casefold(), str(cleaned_data.get("model", "")).casefold(), str(cleaned_data.get("currency", "")).casefold())
            identity = lambda item: (str((item.data or {}).get("provider", "")).casefold(), str((item.data or {}).get("model", "")).casefold(), str((item.data or {}).get("currency", "")).casefold())
        elif kind == "feature_flags":
            logical_key = body.name.casefold()
            identity = lambda item: item.name.casefold()
        else:
            logical_key = str(cleaned_data.get("scope", "")).casefold()
            identity = lambda item: str((item.data or {}).get("scope", "")).casefold()
        existing = next((item for item in rows if identity(item) == logical_key), None)
        if existing:
            previous_data = existing.data or {}
            existing.name, existing.status, existing.data = body.name.strip(), body.status, cleaned_data
            existing.version = (existing.version or 1) + 1
            await record_admin_event(db, actor=actor_from_request(request), action=f"{kind}.updated", entity_type=kind,
                entity_id=existing.id, details={"version": existing.version, "previous_data": previous_data, "new_data": cleaned_data})
            await db.commit(); await db.refresh(existing)
            return _serialize(existing)
    row = AdminResource(kind=kind, name=body.name.strip(), status=body.status, data=cleaned_data)
    db.add(row)
    await db.flush()
    await record_admin_event(db, actor=actor_from_request(request), action=f"{kind}.created", entity_type=kind, entity_id=row.id,
                             details={"version": row.version, "data": row.data} if kind in {"ai_pricing", "ai_prompts"} else None)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.get("/resources/{kind}/{resource_id}/versions")
async def resource_versions(kind: str, resource_id: str, db: AsyncSession = Depends(get_db)):
    if kind not in {"ai_pricing", "ai_prompts"}:
        raise HTTPException(404, "Version history is not available for this resource")
    row = await db.get(AdminResource, resource_id)
    if row is None or row.kind != kind:
        raise HTTPException(404, "Record not found")
    events = (await db.execute(select(AdminAuditEvent).where(AdminAuditEvent.entity_type == kind,
        AdminAuditEvent.entity_id == resource_id).order_by(AdminAuditEvent.created_at))).scalars().all()
    versions = []
    for event in events:
        details = event.details or {}
        if details.get("data") is not None:
            versions.append({"version": details.get("version"), "data": details["data"], "created_at": event.created_at, "actor": event.actor, "action": event.action})
        if details.get("new_data") is not None:
            versions.append({"version": details.get("version"), "data": details["new_data"], "created_at": event.created_at, "actor": event.actor, "action": event.action})
    return {"items": versions}


@router.patch("/resources/{kind}/{resource_id}", dependencies=[Depends(require_role("admin"))])
async def update_resource(kind: str, resource_id: str, body: ResourceWrite, request: Request, db: AsyncSession = Depends(get_db)):
    if kind == "ai_provider_order":
        raise HTTPException(409, "Use the fallback-order endpoint to update provider precedence")
    if kind == "billing_payments":
        raise HTTPException(409, "Ledger entries are append-only; add a correcting entry with a clear reason")
    row = await db.get(AdminResource, resource_id)
    if kind not in RESOURCE_KINDS or row is None or row.kind != kind:
        raise HTTPException(404, "Record not found")
    cleaned_data = _clean_data(body.data)
    _validate_kind_data(kind, body.name.strip(), body.status, cleaned_data)
    if kind == "classes":
        await _validate_class_identity(db, cleaned_data, body.status, exclude_id=row.id)
    previous_status = row.status
    previous_data = row.data or {}
    if kind in {"feature_flags", "rate_limits"}:
        rows = (await db.execute(select(AdminResource).where(AdminResource.kind == kind, AdminResource.id != row.id))).scalars().all()
        identity_key = body.name.casefold() if kind == "feature_flags" else str(cleaned_data.get("scope", "")).casefold()
        for other in rows:
            other_identity = other.name.casefold() if kind == "feature_flags" else str((other.data or {}).get("scope", "")).casefold()
            if other_identity == identity_key:
                raise HTTPException(409, "A record with this flag or rate-limit scope already exists")
    row.name, row.status, row.data = body.name.strip(), body.status, cleaned_data
    row.version = (row.version or 1) + 1
    await record_admin_event(db, actor=actor_from_request(request), action=f"{kind}.updated", entity_type=kind, entity_id=row.id,
                             details={"status_changed": previous_status != row.status, "version": row.version,
                                      "previous_data": previous_data if kind in {"ai_pricing", "ai_prompts", "feature_flags", "rate_limits"} else None,
                                      "new_data": row.data if kind in {"ai_pricing", "ai_prompts", "feature_flags", "rate_limits"} else None})
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.delete("/resources/{kind}/{resource_id}", dependencies=[Depends(require_role("super_admin"))])
async def delete_resource(kind: str, resource_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    if kind == "billing_payments":
        raise HTTPException(409, "Ledger entries are append-only")
    if kind in {"ai_pricing", "ai_prompts", "ai_provider_order"}:
        raise HTTPException(409, "Versioned AI configuration is retained; archive it instead")
    row = await db.get(AdminResource, resource_id)
    if kind not in RESOURCE_KINDS or row is None or row.kind != kind:
        raise HTTPException(404, "Record not found")
    await record_admin_event(db, actor=actor_from_request(request), action=f"{kind}.deleted", entity_type=kind, entity_id=row.id)
    await db.delete(row)
    await db.commit()
    return {"success": True, "id": resource_id}


@router.get("/search")
async def global_search(q: str = Query(..., min_length=2, max_length=120), limit: int = Query(8, ge=1, le=20), db: AsyncSession = Depends(get_db)):
    term = f"%{q.strip()}%"
    assignments = (await db.execute(select(Assignment.id, Assignment.title, Assignment.course_code, Assignment.status)
        .where(or_(Assignment.title.ilike(term), Assignment.course_code.ilike(term), Assignment.short_code.ilike(term)))
        .order_by(desc(Assignment.updated_at)).limit(limit))).all()
    resources = (await db.execute(select(AdminResource.id, AdminResource.kind, AdminResource.name, AdminResource.status)
        .where(or_(AdminResource.name.ilike(term), AdminResource.data.cast(String).ilike(term)))
        .order_by(desc(AdminResource.updated_at)).limit(limit))).all()
    jobs = (await db.execute(select(ScheduledNotification.id, ScheduledNotification.notification_type, ScheduledNotification.status)
        .where(or_(ScheduledNotification.target_jid.ilike(term), ScheduledNotification.id.ilike(term)))
        .order_by(desc(ScheduledNotification.created_at)).limit(limit))).all()
    admins = (await db.execute(select(Administrator.id, Administrator.name, Administrator.phone_or_jid, Administrator.role)
        .where(or_(Administrator.name.ilike(term), Administrator.phone_or_jid.ilike(term), Administrator.role.ilike(term)))
        .order_by(desc(Administrator.updated_at)).limit(limit))).all()
    audit = (await db.execute(select(AdminAuditEvent.id, AdminAuditEvent.action, AdminAuditEvent.entity_type, AdminAuditEvent.entity_id)
        .where(or_(AdminAuditEvent.action.ilike(term), AdminAuditEvent.entity_type.ilike(term), AdminAuditEvent.entity_id.ilike(term), AdminAuditEvent.actor.ilike(term)))
        .order_by(desc(AdminAuditEvent.created_at)).limit(limit))).all()
    assignment_audit = (await db.execute(select(AssignmentAuditLog.id, AssignmentAuditLog.action, AssignmentAuditLog.assignment_id)
        .where(or_(AssignmentAuditLog.action.ilike(term), AssignmentAuditLog.assignment_id.ilike(term), AssignmentAuditLog.actor_jid.ilike(term)))
        .order_by(desc(AssignmentAuditLog.created_at)).limit(limit))).all()
    ai_usage = (await db.execute(select(AIUsageLog.id, AIUsageLog.provider, AIUsageLog.model, AIUsageLog.feature, AIUsageLog.success)
        .where(or_(AIUsageLog.provider.ilike(term), AIUsageLog.model.ilike(term), AIUsageLog.feature.ilike(term)))
        .order_by(desc(AIUsageLog.created_at)).limit(limit))).all()
    resource_path = {"classes": "users", "whatsapp_templates": "whatsapp", "whatsapp_webhooks": "whatsapp",
        "ai_pricing": "ai", "ai_prompts": "ai", "ai_provider_order": "ai", "agent_workflows": "chirpagent", "partner_orders": "chirppartner",
        "partners": "chirppartner", "billing_payments": "billing", "subscriptions": "billing", "feature_flags": "settings",
        "rate_limits": "settings"}
    groups = [
        [{"id": r.id, "label": r.title, "detail": r.course_code, "status": r.status, "type": "assignment", "href": "/dashboard/assignments"} for r in assignments],
        [{"id": r.id, "label": r.name, "detail": r.kind.replace("_", " "), "status": r.status, "type": r.kind, "href": "/dashboard/" + resource_path[r.kind]} for r in resources],
        [{"id": r.id, "label": r.notification_type.replace("_", " "), "detail": r.id, "status": r.status, "type": "job", "href": "/dashboard/queues"} for r in jobs],
        [{"id": r.id, "label": r.name or r.phone_or_jid, "detail": r.role, "status": "active", "type": "administrator", "href": "/dashboard/users"} for r in admins],
        [{"id": r.id, "label": r.action, "detail": f"{r.entity_type} {r.entity_id or ''}".strip(), "status": "recorded", "type": "audit event", "href": "/dashboard/audit"} for r in audit],
        [{"id": r.id, "label": r.provider + " · " + r.model, "detail": r.feature.replace("_", " "), "status": "succeeded" if r.success else "failed", "type": "AI request", "href": "/dashboard/ai"} for r in ai_usage],
        [{"id": r.id, "label": r.action, "detail": "assignment " + r.assignment_id, "status": "recorded", "type": "assignment audit event", "href": "/dashboard/audit"} for r in assignment_audit],
    ]
    results = [group[index] for index in range(limit) for group in groups if index < len(group)]
    return {"items": results[:limit]}


@router.get("/environment")
async def environment_summary():
    return {"environment": settings.APP_ENV, "service": "chirp-backend"}


@router.post("/presence")
async def heartbeat_presence(
    session_hash: str = Header(..., alias="X-Admin-Session", pattern=r"^[a-f0-9]{64}$"),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    dialect = db.bind.dialect.name if db.bind is not None else "postgresql"
    insert = sqlite_insert if dialect == "sqlite" else pg_insert
    statement = insert(AdminPresence).values(session_hash=session_hash, last_seen_at=now)
    statement = statement.on_conflict_do_update(
        index_elements=[AdminPresence.session_hash],
        set_={"last_seen_at": now},
    )
    await db.execute(statement)
    active_since = now - timedelta(seconds=90)
    await db.execute(delete(AdminPresence).where(AdminPresence.last_seen_at < now - timedelta(hours=24)))
    online = int((await db.execute(select(func.count()).select_from(AdminPresence)
        .where(AdminPresence.last_seen_at >= active_since))).scalar_one())
    await db.commit()
    return {"active_sessions": online, "observed_at": now.isoformat()}


@router.get("/billing-summary")
async def billing_summary(metric_range: str = Query("30d", alias="range", pattern="^(24h|7d|30d)$"), db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    hours = {"24h": 24, "7d": 24 * 7, "30d": 24 * 30}[metric_range]
    since = now - timedelta(hours=hours)
    rows = (await db.execute(select(AdminResource.created_at, AdminResource.data)
        .where(AdminResource.kind == "billing_payments", AdminResource.status != "reversed", AdminResource.created_at >= since)
        .order_by(AdminResource.created_at))).all()
    interval = timedelta(hours=1) if metric_range == "24h" else timedelta(days=1)
    count = 24 if metric_range == "24h" else (7 if metric_range == "7d" else 30)
    current = now.replace(minute=0, second=0, microsecond=0) if metric_range == "24h" else now.replace(hour=0, minute=0, second=0, microsecond=0)
    start = current - interval * (count - 1)
    buckets = [0 for _ in range(count)]
    total_minor = 0
    transaction_count = 0
    for created_at, data in rows:
        amount = (data or {}).get("amount_minor", 0)
        if not isinstance(amount, int) or isinstance(amount, bool) or amount < 0:
            continue
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        delta = created_at.astimezone(timezone.utc) - start
        index = int(delta.total_seconds() // interval.total_seconds())
        if 0 <= index < count:
            buckets[index] += amount
            total_minor += amount
            transaction_count += 1
    return {"range": metric_range, "total_minor": total_minor, "transaction_count": transaction_count,
        "trend": [{"timestamp": (start + interval * index).isoformat(), "amount_minor": value} for index, value in enumerate(buckets)]}


@router.get("/ai-usage/summary")
async def ai_usage_summary(metric_range: str = Query("30d", alias="range", pattern="^(24h|7d|30d)$"), db: AsyncSession = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(hours={"24h": 24, "7d": 168, "30d": 720}[metric_range])
    conditions = AIUsageLog.created_at >= since
    totals = (await db.execute(select(
        func.count(AIUsageLog.id),
        func.coalesce(func.sum(case((AIUsageLog.success.is_(True), 1), else_=0)), 0),
        func.coalesce(func.sum(case((AIUsageLog.success.is_(False), 1), else_=0)), 0),
        func.coalesce(func.sum(AIUsageLog.input_tokens), 0),
        func.coalesce(func.sum(AIUsageLog.output_tokens), 0),
        func.sum(case(((AIUsageLog.input_tokens.is_(None)) | (AIUsageLog.output_tokens.is_(None)), 1), else_=0)),
    ).where(conditions))).one()
    cost_rows = (await db.execute(select(AIUsageLog.cost_currency, func.sum(AIUsageLog.cost_micros))
        .where(conditions, AIUsageLog.cost_currency.is_not(None)).group_by(AIUsageLog.cost_currency))).all()
    costs = {currency: int(total or 0) for currency, total in cost_rows}
    feature_rows = (await db.execute(select(AIUsageLog.feature, func.count(AIUsageLog.id),
        func.coalesce(func.sum(AIUsageLog.input_tokens), 0) + func.coalesce(func.sum(AIUsageLog.output_tokens), 0),
        AIUsageLog.cost_currency, func.sum(AIUsageLog.cost_micros))
        .where(conditions).group_by(AIUsageLog.feature, AIUsageLog.cost_currency)
        .order_by(desc(func.count(AIUsageLog.id))))).all()
    return {
        "range": metric_range,
        "request_count": int(totals[0] or 0),
        "successful_requests": int(totals[1] or 0),
        "failed_requests": int(totals[2] or 0),
        "input_tokens": int(totals[3] or 0),
        "output_tokens": int(totals[4] or 0),
        "token_counts_complete": int(totals[5] or 0) == 0,
        "cost_micros_by_currency": costs,
        "by_feature": [{"feature": feature, "requests": int(count), "tokens": int(tokens or 0),
            "cost_currency": currency, "cost_micros": int(cost or 0) if cost is not None else None}
            for feature, count, tokens, currency, cost in feature_rows],
    }


@router.get("/ai-usage")
async def list_ai_usage(
    search: Optional[str] = Query(None, max_length=160), feature: Optional[str] = None,
    success: Optional[bool] = None, page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(AIUsageLog)
    count_query = select(func.count()).select_from(AIUsageLog)
    conditions = []
    if search and search.strip():
        needle = f"%{search.strip()[:120]}%"
        conditions.append(or_(AIUsageLog.provider.ilike(needle), AIUsageLog.model.ilike(needle), AIUsageLog.feature.ilike(needle)))
    if feature:
        conditions.append(AIUsageLog.feature == feature)
    if success is not None:
        conditions.append(AIUsageLog.success == success)
    if conditions:
        query = query.where(*conditions)
        count_query = count_query.where(*conditions)
    total = int((await db.execute(count_query)).scalar_one())
    rows = (await db.execute(query.order_by(desc(AIUsageLog.created_at)).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    items = [{"id": row.id, "provider": row.provider, "model": row.model, "feature": row.feature,
        "success": row.success, "input_tokens": row.input_tokens, "output_tokens": row.output_tokens,
        "latency_ms": row.latency_ms, "cost_micros": row.cost_micros, "cost_currency": row.cost_currency,
        "pricing_version": row.pricing_version, "prompt_version": row.prompt_version,
        "created_at": row.created_at.isoformat()} for row in rows]
    return page_result(items, total, page, page_size)


@router.get("/audit-logs/export")
async def export_audit_logs(search: Optional[str] = None, action: Optional[str] = None, actor: Optional[str] = None,
                            date_from: Optional[datetime] = None, date_to: Optional[datetime] = None,
                            db: AsyncSession = Depends(get_db)):
    events = union_all(
        select(AdminAuditEvent.id.label("id"), AdminAuditEvent.created_at.label("created_at"), AdminAuditEvent.actor.label("actor"),
               AdminAuditEvent.action.label("action"), AdminAuditEvent.entity_type.label("entity_type"), AdminAuditEvent.entity_id.label("entity_id"),
               AdminAuditEvent.details.label("details")),
        select(AssignmentAuditLog.id, AssignmentAuditLog.created_at, AssignmentAuditLog.actor_jid,
               AssignmentAuditLog.action, literal("assignment"), AssignmentAuditLog.assignment_id, AssignmentAuditLog.new_state),
    ).subquery()
    query = select(events)
    if search:
        term = f"%{search.strip()[:120]}%"
        query = query.where(or_(events.c.entity_id.ilike(term), events.c.entity_type.ilike(term), events.c.details.cast(String).ilike(term)))
    if action:
        query = query.where(events.c.action.ilike(f"%{action.strip()[:100]}%"))
    if actor:
        query = query.where(events.c.actor.ilike(f"%{actor.strip()[:120]}%"))
    if date_from:
        query = query.where(events.c.created_at >= date_from)
    if date_to:
        query = query.where(events.c.created_at <= date_to)
    rows = (await db.execute(query.order_by(desc(events.c.created_at)).limit(10000))).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["id", "created_at", "actor", "action", "entity_type", "entity_id", "details"])
    def safe_cell(value: Any) -> Any:
        if isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False, default=str)
        if isinstance(value, str) and value.startswith(("=", "+", "-", "@")):
            return "'" + value
        return value
    for row in rows:
        writer.writerow([safe_cell(value) for value in (row.id, row.created_at.isoformat(), row.actor or "", row.action,
            row.entity_type, row.entity_id or "", row.details or {})])
    return Response(buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=chirp-audit.csv", "Cache-Control": "no-store"})
