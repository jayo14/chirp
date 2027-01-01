from typing import List, Optional, Literal
from datetime import datetime, timedelta, timezone
import json
import time
from urllib.parse import urlsplit
from fastapi import APIRouter, Depends, HTTPException, status, Path, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import String, select, desc, func, union_all, literal, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth, require_role
from backend.app.models.admin import Administrator
from backend.app.models.admin_resource import AdminResource
from backend.app.models.audit import AssignmentAuditLog, AdminAuditEvent
from backend.app.models.notification import NotificationType, NotificationStatus, ScheduledNotification
from backend.app.schemas.assignment import AssignmentOut
from backend.app.schemas.notification import ScheduledNotificationOut
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.repositories.settings_repo import SettingsRepository

from backend.app.services.metrics_service import MetricsService
from backend.app.services.notifications.digest import queue_weekly_digests
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from backend.app.api.pagination import page_result
from backend.app.services.admin_audit_service import actor_from_request, record_admin_event
from backend.app.services.settings_security import safe_setting
from backend.app.services.error_redaction import redact_error
from backend.app.integrations.ai.factory import build_ai_provider
from backend.app.services.rate_limit_service import configured_rate_limit
from backend.app.services.ai_usage_context import feature_is_enabled
from backend.app.services import maintenance

router = APIRouter(
    prefix="/api/v1/admin",
    tags=["Admin"],
    dependencies=[Depends(verify_admin_auth), Depends(configured_rate_limit("admin_api"))],
)


def _safe_ai_summary() -> dict:
    supported_providers = {"mock", "gemini", "deepseek", "openai", "gpt", "openai_compatible"}
    primary_name = settings.AI_PROVIDER.casefold()
    primary_supported = primary_name in supported_providers
    fallback_entries = []
    fallback_valid = True
    if settings.AI_FALLBACK_PROVIDERS:
        try:
            parsed = json.loads(settings.AI_FALLBACK_PROVIDERS)
            if not isinstance(parsed, list):
                raise ValueError("Fallback configuration must be a list")
            fallback_entries = [item for item in parsed if isinstance(item, dict) and item.get("provider")]
        except (TypeError, ValueError, json.JSONDecodeError):
            fallback_valid = False

    def safe_endpoint(value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        try:
            parsed_url = urlsplit(value)
            if not parsed_url.scheme or not parsed_url.hostname:
                return "Configured"
            return f"{parsed_url.scheme}://{parsed_url.hostname}"
        except ValueError:
            return "Configured"

    return {
        "primary": {
            "id": f"{settings.AI_PROVIDER.casefold()}:{settings.AI_MODEL}",
            "provider": settings.AI_PROVIDER,
            "model": settings.AI_MODEL,
            "endpoint": safe_endpoint(settings.AI_BASE_URL),
            "configured": primary_name == "mock" or (primary_supported and bool(settings.AI_API_KEY)),
            "mock": primary_name == "mock",
            "supported": primary_supported,
        },
        "fallbacks": [
            {
                "provider": str(item.get("provider")),
                "model": item.get("model") or ("deepseek-ai/DeepSeek-V4-Flash-0731" if str(item.get("provider")).casefold() == "deepseek" else settings.AI_MODEL),
                "endpoint": safe_endpoint(item.get("base_url")),
                "configured": bool(item.get("api_key") or settings.AI_API_KEY),
                "id": f"{str(item.get('provider')).casefold()}:{item.get('model') or ('deepseek-ai/DeepSeek-V4-Flash-0731' if str(item.get('provider')).casefold() == 'deepseek' else settings.AI_MODEL)}",
            }
            for item in fallback_entries
        ],
        "fallback_configuration_valid": fallback_valid,
    }


@router.get("/ai-operations")
async def get_ai_operations(db: AsyncSession = Depends(get_db)):
    summary = _safe_ai_summary()
    saved = (await db.execute(select(AdminResource).where(AdminResource.kind == "ai_provider_order", AdminResource.status == "active").order_by(desc(AdminResource.updated_at)))).scalars().first()
    if saved and isinstance((saved.data or {}).get("providers"), list):
        ids = (saved.data or {}).get("providers", [])
        by_id = {item["id"]: item for item in summary["fallbacks"]}
        if len(ids) == len(by_id) and set(ids) == set(by_id):
            summary["fallbacks"] = [by_id[item] for item in ids]
    return summary


class AIProviderOrderRequest(BaseModel):
    providers: List[str] = Field(max_length=20)


@router.put("/ai-operations/order", dependencies=[Depends(require_role("super_admin"))])
async def update_ai_provider_order(body: AIProviderOrderRequest, request: Request, db: AsyncSession = Depends(get_db)):
    summary = _safe_ai_summary()
    allowed = [item["id"] for item in summary["fallbacks"]]
    if not allowed:
        raise HTTPException(status_code=409, detail="No fallback providers are configured")
    if len(body.providers) != len(allowed) or len(set(body.providers)) != len(body.providers) or set(body.providers) != set(allowed):
        raise HTTPException(status_code=422, detail="Choose every configured fallback provider exactly once")
    existing = (await db.execute(select(AdminResource).where(AdminResource.kind == "ai_provider_order").order_by(desc(AdminResource.updated_at)))).scalars().first()
    if existing:
        existing.name = "Fallback provider order"
        existing.status = "active"
        existing.data = {"providers": body.providers}
    else:
        existing = AdminResource(kind="ai_provider_order", name="Fallback provider order", status="active", data={"providers": body.providers})
        db.add(existing)
    await db.flush()
    await record_admin_event(db, actor=actor_from_request(request), action="ai.provider_order_updated", entity_type="ai_provider_order",
        entity_id=existing.id, details={"provider_count": len(body.providers)})
    await db.commit()
    return {"providers": body.providers}


@router.post("/ai-operations/test", dependencies=[Depends(require_role("super_admin"))])
async def test_ai_provider(request: Request, db: AsyncSession = Depends(get_db)):
    summary = _safe_ai_summary()
    if summary["primary"]["mock"]:
        raise HTTPException(status_code=409, detail="AI is configured to use the mock provider; no real provider connection can be tested")
    if not summary["primary"]["supported"]:
        raise HTTPException(status_code=409, detail="The configured AI provider is not supported")

    started = time.perf_counter()
    try:
        provider = build_ai_provider(
            settings.AI_PROVIDER,
            api_key=settings.AI_API_KEY,
            model=settings.AI_MODEL,
            base_url=settings.AI_BASE_URL,
        )
        # Send a fixed, non-user prompt and discard the provider response.
        await provider.classify_message("Connection check. Classify this as ordinary conversation.")
    except Exception as exc:
        await record_admin_event(
            db,
            actor=actor_from_request(request),
            action="ai.provider_test_failed",
            entity_type="ai_provider",
            entity_id=settings.AI_PROVIDER,
        )
        await db.commit()
        raise HTTPException(status_code=502, detail="AI provider connection failed. Check the configured credentials and provider availability, then retry.") from exc

    latency_ms = round((time.perf_counter() - started) * 1000)
    await record_admin_event(
        db,
        actor=actor_from_request(request),
        action="ai.provider_test_succeeded",
        entity_type="ai_provider",
        entity_id=settings.AI_PROVIDER,
        details={"latency_ms": latency_ms},
    )
    await db.commit()
    return {"success": True, "provider": settings.AI_PROVIDER, "latency_ms": latency_ms}


class AddAdminRequest(BaseModel):
    phone_or_jid: str = Field(min_length=5, max_length=128)
    name: Optional[str] = Field(None, max_length=255)
    role: Literal["admin", "moderator", "super_admin"] = "admin"

    @field_validator("phone_or_jid")
    @classmethod
    def normalize_phone_or_jid(cls, value: str) -> str:
        normalized = AdminRepository.normalize_jid(value)
        if len(normalized) < 5 or normalized.startswith("@") or normalized.endswith("@"):
            raise ValueError("Enter a valid phone number or WhatsApp JID")
        return normalized

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() or None if value is not None else None


@router.get("/whatsapp-status")
async def get_whatsapp_status():
    status = await WhatsAppGatewayClient().get_status()
    return {
        "status": status.get("status", "unreachable"),
        "connected_phone": status.get("connectedPhone"),
        "uptime": status.get("uptime"),
    }


# Whoever scans the code becomes the bot's number.
@router.get("/whatsapp-pairing", dependencies=[Depends(require_role("super_admin"))])
async def get_whatsapp_pairing():
    qr = await WhatsAppGatewayClient().get_qr_image()
    return {"qr_data_url": qr}


@router.get("/whatsapp/groups", dependencies=[Depends(require_role("admin"))])
async def whatsapp_groups(refresh: bool = False, db: AsyncSession = Depends(get_db)):
    """Groups Chirp is in: their admins (marked when they are also Chirp admins), whether a class is served there,
    and any pending sign-up whose course rep is an admin of the group."""
    from backend.app.models.admin_resource import AdminResource
    from backend.app.models.class_signup import ClassSignup
    from backend.app.models.admin import Administrator
    from backend.app.services import class_signup_service as signups
    from backend.app.services.group_directory import group_directory

    groups = await group_directory.groups(WhatsAppGatewayClient(), force=refresh)
    if groups is None:
        raise HTTPException(status_code=502, detail="The WhatsApp gateway could not list groups")
    norm = AdminRepository.normalize_jid
    rows = (await db.execute(select(AdminResource).where(AdminResource.kind == "classes", AdminResource.status == "active"))).scalars().all()
    monitored = {str((r.data or {}).get("group_jid", "")).strip(): r for r in rows}
    chirp_admins = {norm(a.phone_or_jid): a.name or "Chirp admin" for a in (await db.execute(select(Administrator).where(Administrator.is_active.is_(True)))).scalars().all()}
    pending = [x for x in (await db.execute(select(ClassSignup).where(ClassSignup.status == "pending"))).scalars().all() if signups.effective_status(x) == "pending"]

    items = []
    for g in groups:
        admin_phones = [norm(a) for a in g.get("admins", [])]
        klass = monitored.get(g["jid"])
        suggestion = None
        if klass is None:
            hit = next((x for x in pending if norm(x.rep_phone) in admin_phones), None)
            if hit:
                suggestion = {"signup_id": hit.id, "class_name": hit.class_name, "rep_name": hit.rep_name}
        items.append({
            **g,
            "admins": [{"phone": ph, "chirp_admin": ph in chirp_admins, "name": chirp_admins.get(ph)} for ph in admin_phones],
            "monitored": klass is not None or g["jid"] == settings.CLASS_GROUP_JID,
            "class_id": klass.id if klass else None,
            "class_name": klass.name if klass else None,
            "suggested_signup": suggestion,
        })
    return {"items": items}


class MaintenanceRequest(BaseModel):
    paused: bool


async def _switch_maintenance(db: AsyncSession, request: Request, paused: bool, group_jid: Optional[str] = None) -> dict:
    await maintenance.set_paused(db, paused, group_jid)
    await record_admin_event(db, actor=actor_from_request(request), action="maintenance.paused" if paused else "maintenance.resumed",
        entity_type="maintenance", entity_id=group_jid or "all")
    await db.commit()
    return await maintenance.state(db)


@router.get("/maintenance")
async def get_maintenance(db: AsyncSession = Depends(get_db)):
    return await maintenance.state(db)


@router.put("/maintenance/all", dependencies=[Depends(require_role("super_admin"))])
async def set_global_maintenance(body: MaintenanceRequest, request: Request, db: AsyncSession = Depends(get_db)):
    return await _switch_maintenance(db, request, body.paused)


@router.put("/maintenance/groups/{group_jid}", dependencies=[Depends(require_role("admin"))])
async def set_group_maintenance(
    request: Request, body: MaintenanceRequest,
    group_jid: str = Path(max_length=64, pattern=r"^[0-9-]+@g\.us$"),
    db: AsyncSession = Depends(get_db),
):
    return await _switch_maintenance(db, request, body.paused, group_jid)


@router.post("/whatsapp/reconnect", dependencies=[Depends(require_role("admin"))])
async def reconnect_whatsapp(request: Request, db: AsyncSession = Depends(get_db)):
    if not await WhatsAppGatewayClient().restart_session():
        raise HTTPException(status_code=502, detail="The WhatsApp gateway could not be reached")
    await record_admin_event(db, actor=actor_from_request(request), action="whatsapp.reconnect", entity_type="whatsapp_session", entity_id="gateway")
    await db.commit()
    return {"ok": True}


@router.post("/whatsapp/unlink", dependencies=[Depends(require_role("super_admin"))])
async def unlink_whatsapp(request: Request, db: AsyncSession = Depends(get_db)):
    """Log the bot's number out of WhatsApp; a fresh pairing QR then appears for linking again."""
    if not await WhatsAppGatewayClient().unlink_session():
        raise HTTPException(status_code=502, detail="The WhatsApp gateway could not be reached")
    await record_admin_event(db, actor=actor_from_request(request), action="whatsapp.unlink", entity_type="whatsapp_session", entity_id="gateway")
    await db.commit()
    return {"ok": True}


@router.get("/whatsapp-metrics")
async def get_whatsapp_metrics(metric_range: str = Query("30d", alias="range", pattern="^(24h|7d|30d)$"), db: AsyncSession = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(hours={"24h": 24, "7d": 168, "30d": 720}[metric_range])
    result = await db.execute(select(ScheduledNotification.status, func.count(ScheduledNotification.id))
        .where(ScheduledNotification.created_at >= since).group_by(ScheduledNotification.status))
    counts = {status_value.value: int(count) for status_value, count in result.all()}
    sent = counts.get(NotificationStatus.SENT.value, 0)
    failed = counts.get(NotificationStatus.FAILED.value, 0)
    pending = counts.get(NotificationStatus.PENDING.value, 0) + counts.get(NotificationStatus.CLAIMED.value, 0)
    cancelled = counts.get(NotificationStatus.CANCELLED.value, 0)
    return {"range": metric_range, "scheduled": sent + failed + pending + cancelled, "sent": sent,
        "failed": failed, "pending": pending, "cancelled": cancelled,
        "delivery_rate_percent": round(sent / (sent + failed) * 100, 1) if sent + failed else None}


@router.get("/metrics")
async def get_system_metrics(
    metric_range: str = Query("30d", alias="range", pattern="^(24h|7d|30d)$"),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns metrics tracking PRD success indicators:
    detection counts, delivery reliability, duplicate prevention rate.
    """
    metrics_service = MetricsService(db)
    days = {"24h": 1, "7d": 7, "30d": 30}[metric_range]
    return await metrics_service.get_metrics_summary(days)


@router.get("/pending", response_model=List[AssignmentOut])
async def list_pending_assignments(db: AsyncSession = Depends(get_db)):
    repo = AssignmentRepository(db)
    return await repo.list_pending_reviews()


@router.post("/add", dependencies=[Depends(require_role("super_admin"))])
async def add_admin(req: AddAdminRequest, request: Request, db: AsyncSession = Depends(get_db)):
    repo = AdminRepository(db)
    try:
        admin = await repo.add_admin(
            phone_or_jid=req.phone_or_jid,
            name=req.name,
            role=req.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail="That WhatsApp administrator already exists") from exc
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="That WhatsApp administrator already exists") from exc
    await record_admin_event(db, actor=actor_from_request(request), action="admin.added", entity_type="administrator", entity_id=admin.id, details={"role": admin.role})
    await db.commit()
    return {"success": True, "admin_id": admin.id, "phone_or_jid": admin.phone_or_jid}


@router.post("/trigger-digest", dependencies=[Depends(require_role("admin"))])
async def trigger_weekly_digest(request: Request, db: AsyncSession = Depends(get_db)):
    """
    Manually queues the weekly assignment digest to every class group.
    """
    if not await feature_is_enabled(db, "weekly_digest_scheduling"):
        raise HTTPException(status_code=409, detail="Weekly digest scheduling is disabled in System Settings")
    now_utc = datetime.now(timezone.utc)
    queued = await queue_weekly_digests(db, now_utc)
    if not queued:
        raise HTTPException(status_code=409, detail="Chirp is not serving any class group yet")
    await record_admin_event(
        db,
        actor=actor_from_request(request),
        action="notification.digest_queued",
        entity_type="notification",
        entity_id=queued[0].id,
        details={"notification_type": NotificationType.WEEKLY_DIGEST.value, "classes": len(queued)},
    )
    await db.commit()
    return {"success": True, "notification_id": queued[0].id, "classes": len(queued), "scheduled_for": str(now_utc)}


@router.get("/notifications")
async def list_notifications(
    status: Optional[NotificationStatus] = Query(None),
    search: Optional[str] = Query(None, max_length=200),
    page: Optional[int] = Query(None, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    conditions = []
    if status:
        conditions.append(ScheduledNotification.status == status)
    if search:
        needle = f"%{search.strip()}%"
        conditions.append(or_(
            ScheduledNotification.target_jid.ilike(needle),
            ScheduledNotification.notification_type.ilike(needle),
            ScheduledNotification.assignment_id.ilike(needle),
        ))
    stmt = select(ScheduledNotification).order_by(desc(ScheduledNotification.created_at))
    count_stmt = select(func.count(ScheduledNotification.id))
    if conditions:
        stmt = stmt.where(*conditions)
        count_stmt = count_stmt.where(*conditions)
    paginated = page is not None or search is not None
    effective_page = page or 1
    if paginated:
        stmt = stmt.offset((effective_page - 1) * page_size).limit(page_size)
    result = await db.execute(stmt)
    items = list(result.scalars().all())
    for item in items:
        item.last_error = redact_error(item.last_error)
    if not paginated:
        return items
    total = (await db.execute(count_stmt)).scalar_one()
    return page_result(items, total, effective_page, page_size)


@router.get("/dead-letters")
async def list_dead_letters(
    page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=200), db: AsyncSession = Depends(get_db),
):
    conditions = [ScheduledNotification.status == NotificationStatus.FAILED,
                  ScheduledNotification.retry_count >= ScheduledNotification.max_retries]
    if search:
        needle = f"%{search.strip()}%"
        conditions.append(or_(ScheduledNotification.id.ilike(needle), ScheduledNotification.target_jid.ilike(needle), ScheduledNotification.last_error.ilike(needle)))
    total = int((await db.execute(select(func.count()).select_from(ScheduledNotification).where(*conditions))).scalar_one())
    rows = (await db.execute(select(ScheduledNotification).where(*conditions)
        .order_by(desc(ScheduledNotification.updated_at)).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    items = [{"id": row.id, "notification_type": row.notification_type.value,
              "assignment_id": row.assignment_id, "target_jid": row.target_jid,
              "retry_count": row.retry_count, "max_retries": row.max_retries,
              "last_error": redact_error(row.last_error), "created_at": row.created_at.isoformat(),
              "updated_at": row.updated_at.isoformat()} for row in rows]
    return page_result(items, total, page, page_size)


@router.get("/admins")
async def list_admins(
    search: Optional[str] = Query(None, max_length=200),
    is_active: Optional[bool] = Query(None),
    page: Optional[int] = Query(None, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Administrator).order_by(desc(Administrator.created_at))
    count_stmt = select(func.count(Administrator.id))
    if is_active is not None:
        stmt = stmt.where(Administrator.is_active == is_active)
        count_stmt = count_stmt.where(Administrator.is_active == is_active)
    if search:
        needle = f"%{search.strip()}%"
        filters = or_(Administrator.phone_or_jid.ilike(needle), Administrator.name.ilike(needle), Administrator.role.ilike(needle))
        stmt = stmt.where(filters)
        count_stmt = count_stmt.where(filters)
    paginated = page is not None or search is not None or is_active is not None
    effective_page = page or 1
    if paginated:
        stmt = stmt.offset((effective_page - 1) * page_size).limit(page_size)
    result = await db.execute(stmt)
    admins = result.scalars().all()
    items = [
        {
            "id": a.id,
            "phone_or_jid": a.phone_or_jid,
            "name": a.name,
            "is_active": a.is_active,
            "role": a.role,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "updated_at": a.updated_at.isoformat() if a.updated_at else None,
        }
        for a in admins
    ]
    if not paginated:
        return items
    total = (await db.execute(count_stmt)).scalar_one()
    return page_result(items, total, effective_page, page_size)


@router.get("/audit-logs")
async def list_audit_logs(
    search: Optional[str] = Query(None, max_length=200),
    action: Optional[str] = Query(None, max_length=100),
    actor: Optional[str] = Query(None, max_length=255),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    page: Optional[int] = Query(None, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    events = union_all(
        select(
            AssignmentAuditLog.id.label("id"),
            AssignmentAuditLog.assignment_id.label("entity_id"),
            literal("assignment").label("entity_type"),
            AssignmentAuditLog.action.label("action"),
            AssignmentAuditLog.actor_jid.label("actor"),
            AssignmentAuditLog.new_state.label("details"),
            AssignmentAuditLog.created_at.label("created_at"),
        ),
        select(
            AdminAuditEvent.id,
            AdminAuditEvent.entity_id,
            AdminAuditEvent.entity_type,
            AdminAuditEvent.action,
            AdminAuditEvent.actor,
            AdminAuditEvent.details,
            AdminAuditEvent.created_at,
        ),
    ).subquery()
    conditions = []
    if action:
        conditions.append(events.c.action.ilike(f"%{action.strip()}%"))
    if actor:
        conditions.append(events.c.actor.ilike(f"%{actor.strip()}%"))
    if search:
        needle = f"%{search.strip()}%"
        conditions.append(or_(events.c.action.ilike(needle), events.c.actor.ilike(needle), events.c.entity_id.ilike(needle), events.c.entity_type.ilike(needle), events.c.details.cast(String).ilike(needle)))
    if date_from:
        conditions.append(events.c.created_at >= date_from)
    if date_to:
        conditions.append(events.c.created_at <= date_to)
    stmt = select(events).order_by(events.c.created_at.desc())
    count_stmt = select(func.count()).select_from(events)
    if conditions:
        stmt = stmt.where(*conditions)
        count_stmt = count_stmt.where(*conditions)
    paginated = page is not None or any((search, action, actor, date_from, date_to))
    effective_page = page or 1
    stmt = stmt.offset((effective_page - 1) * page_size).limit(page_size if paginated else 100)
    result = await db.execute(stmt)
    items = [dict(row._mapping) for row in result]
    if not paginated:
        return items
    total = (await db.execute(count_stmt)).scalar_one()
    return page_result(items, total, effective_page, page_size)


class AdminToggleRequest(BaseModel):
    is_active: bool


@router.patch("/admins/{admin_id}", dependencies=[Depends(require_role("super_admin"))])
async def toggle_admin(
    admin_id: str,
    req: AdminToggleRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    repo = AdminRepository(db)
    admin = await repo.set_active(admin_id, req.is_active)
    if not admin:
        raise HTTPException(status_code=404, detail="Administrator not found")
    await record_admin_event(db, actor=actor_from_request(request), action="admin.status_changed", entity_type="administrator", entity_id=admin.id, details={"is_active": admin.is_active})
    await db.commit()
    return {
        "success": True,
        "admin_id": admin.id,
        "is_active": admin.is_active,
    }


class NotificationActionResponse(BaseModel):
    success: bool
    notification_id: str
    status: str


@router.post("/notifications/{notification_id}/retry", response_model=NotificationActionResponse, dependencies=[Depends(require_role("admin"))])
async def retry_notification(
    notification_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    existing = await db.get(ScheduledNotification, notification_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Notification not found")
    if existing.status != NotificationStatus.FAILED:
        raise HTTPException(status_code=409, detail="Only failed notifications can be retried")
    notification = await repo.retry(notification_id)
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")
    await record_admin_event(db, actor=actor_from_request(request), action="notification.retried", entity_type="notification", entity_id=notification.id)
    await db.commit()
    return {
        "success": True,
        "notification_id": notification.id,
        "status": notification.status,
    }


@router.post("/notifications/{notification_id}/cancel", response_model=NotificationActionResponse, dependencies=[Depends(require_role("admin"))])
async def cancel_notification(
    notification_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    existing = await db.get(ScheduledNotification, notification_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Notification not found")
    if existing.status != NotificationStatus.PENDING:
        raise HTTPException(status_code=409, detail="Only pending notifications can be cancelled")
    notification = await repo.cancel(notification_id)
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")
    await record_admin_event(db, actor=actor_from_request(request), action="notification.cancelled", entity_type="notification", entity_id=notification.id)
    await db.commit()
    return {
        "success": True,
        "notification_id": notification.id,
        "status": notification.status,
    }


class SettingRequest(BaseModel):
    key: str = Field(min_length=1, max_length=100)
    value: str
    description: Optional[str] = Field(None, max_length=255)

    @field_validator("key")
    @classmethod
    def clean_key(cls, value: str) -> str:
        key = value.strip()
        if not key:
            raise ValueError("Setting key cannot be blank")
        return key


class SettingOut(BaseModel):
    key: str
    value: Optional[str] = None
    description: Optional[str] = None
    is_secret: bool = False
    configured: bool = True
    updated_at: Optional[datetime] = None


class TunableUpdate(BaseModel):
    value: Optional[float] = None  # null restores the default


@router.get("/tunables")
async def list_tunables(db: AsyncSession = Depends(get_db)):
    from backend.app.services import runtime_settings

    return await runtime_settings.describe(db)


@router.put("/tunables/{key}", dependencies=[Depends(require_role("super_admin"))])
async def update_tunable(key: str, req: TunableUpdate, request: Request, db: AsyncSession = Depends(get_db)):
    from backend.app.services import runtime_settings

    tunable = runtime_settings.TUNABLES.get(key)
    if tunable is None:
        raise HTTPException(status_code=404, detail="Unknown setting")
    repo = SettingsRepository(db)
    if req.value is None:
        await repo.delete(tunable.setting_key)
    else:
        try:
            value = tunable.parse(req.value)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        await repo.set(tunable.setting_key, f"{value:g}", tunable.label)
    await record_admin_event(
        db, actor=actor_from_request(request), action="setting.updated", entity_type="setting",
        entity_id=tunable.setting_key, details={"value": req.value},
    )
    await db.commit()
    return next(r for r in await runtime_settings.describe(db) if r["key"] == key)


@router.get("/settings", response_model=List[SettingOut])
async def list_settings(db: AsyncSession = Depends(get_db)):
    from backend.app.models.settings import BotSetting

    result = await db.execute(select(BotSetting).order_by(BotSetting.key))
    return [safe_setting(setting) for setting in result.scalars().all()]


@router.post("/settings", response_model=SettingOut, dependencies=[Depends(require_role("super_admin"))])
async def set_setting(req: SettingRequest, request: Request, db: AsyncSession = Depends(get_db)):
    repo = SettingsRepository(db)
    existed = await repo.get(req.key) is not None
    setting = await repo.set(req.key, req.value, req.description)
    await record_admin_event(
        db,
        actor=actor_from_request(request),
        action="setting.updated" if existed else "setting.created",
        entity_type="setting",
        entity_id=setting.key,
        details={"is_secret": safe_setting(setting)["is_secret"]},
    )
    await db.commit()
    return safe_setting(setting)


@router.patch("/settings/{key}", response_model=SettingOut, dependencies=[Depends(require_role("super_admin"))])
async def update_setting(
    key: str,
    req: SettingRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    repo = SettingsRepository(db)
    if await repo.get(key) is None:
        raise HTTPException(status_code=404, detail="Setting not found")
    setting = await repo.set(key, req.value, req.description)
    await record_admin_event(
        db,
        actor=actor_from_request(request),
        action="setting.updated",
        entity_type="setting",
        entity_id=setting.key,
        details={"is_secret": safe_setting(setting)["is_secret"]},
    )
    await db.commit()
    return safe_setting(setting)


@router.delete("/settings/{key}", dependencies=[Depends(require_role("super_admin"))])
async def delete_setting(key: str, request: Request, db: AsyncSession = Depends(get_db)):
    repo = SettingsRepository(db)
    setting = await repo.get(key)
    if setting is None:
        raise HTTPException(status_code=404, detail="Setting not found")
    was_secret = safe_setting(setting)["is_secret"]
    await repo.delete(key)
    await record_admin_event(
        db,
        actor=actor_from_request(request),
        action="setting.deleted",
        entity_type="setting",
        entity_id=key,
        details={"is_secret": was_secret},
    )
    await db.commit()
    return {"success": True, "key": key}
