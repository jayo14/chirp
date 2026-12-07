from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status, Query
from pydantic import BaseModel
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth
from backend.app.models.admin import Administrator
from backend.app.models.audit import AssignmentAuditLog
from backend.app.models.notification import NotificationType, ScheduledNotification
from backend.app.schemas.assignment import AssignmentOut
from backend.app.schemas.notification import ScheduledNotificationOut
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.admin_repo import AdminRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.repositories.settings_repo import SettingsRepository

from backend.app.services.metrics_service import MetricsService

router = APIRouter(
    prefix="/api/v1/admin",
    tags=["Admin"],
    dependencies=[Depends(verify_admin_auth)],
)


class AddAdminRequest(BaseModel):
    phone_or_jid: str
    name: Optional[str] = None
    role: str = "admin"


@router.get("/metrics")
async def get_system_metrics(db: AsyncSession = Depends(get_db)):
    """
    Returns metrics tracking PRD success indicators:
    detection counts, delivery reliability, duplicate prevention rate.
    """
    metrics_service = MetricsService(db)
    return await metrics_service.get_metrics_summary()


@router.get("/pending", response_model=List[AssignmentOut])
async def list_pending_assignments(db: AsyncSession = Depends(get_db)):
    repo = AssignmentRepository(db)
    return await repo.list_pending_reviews()


@router.post("/add")
async def add_admin(req: AddAdminRequest, db: AsyncSession = Depends(get_db)):
    repo = AdminRepository(db)
    admin = await repo.add_admin(
        phone_or_jid=req.phone_or_jid,
        name=req.name,
        role=req.role,
    )
    await db.commit()
    return {"success": True, "admin_id": admin.id, "phone_or_jid": admin.phone_or_jid}


@router.post("/trigger-digest")
async def trigger_weekly_digest(db: AsyncSession = Depends(get_db)):
    """
    Manually queues the weekly assignment digest to the class group.
    """
    notif_repo = NotificationRepository(db)
    now_utc = datetime.now(timezone.utc)
    notification = await notif_repo.create_notification(
        notification_type=NotificationType.WEEKLY_DIGEST,
        target_jid=settings.CLASS_GROUP_JID,
        scheduled_for=now_utc,
    )
    await db.commit()
    return {"success": True, "notification_id": notification.id, "scheduled_for": str(now_utc)}


@router.get("/notifications", response_model=List[ScheduledNotificationOut])
async def list_notifications(
    status: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    stmt = select(ScheduledNotification).order_by(desc(ScheduledNotification.created_at))
    if status:
        stmt = stmt.where(ScheduledNotification.status == status)
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/admins")
async def list_admins(db: AsyncSession = Depends(get_db)):
    stmt = select(Administrator).order_by(desc(Administrator.created_at))
    result = await db.execute(stmt)
    admins = result.scalars().all()
    return [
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


@router.get("/audit-logs")
async def list_audit_logs(db: AsyncSession = Depends(get_db)):
    stmt = select(AssignmentAuditLog).order_by(desc(AssignmentAuditLog.created_at)).limit(100)
    result = await db.execute(stmt)
    logs = result.scalars().all()
    return [
        {
            "id": log.id,
            "assignment_id": log.assignment_id,
            "action": log.action,
            "actor_jid": log.actor_jid,
            "previous_state": log.previous_state,
            "new_state": log.new_state,
            "created_at": log.created_at.isoformat() if log.created_at else None,
        }
        for log in logs
    ]


class AdminToggleRequest(BaseModel):
    is_active: bool


@router.patch("/admins/{admin_id}")
async def toggle_admin(
    admin_id: str,
    req: AdminToggleRequest,
    db: AsyncSession = Depends(get_db),
):
    repo = AdminRepository(db)
    admin = await repo.set_active(admin_id, req.is_active)
    if not admin:
        raise HTTPException(status_code=404, detail="Administrator not found")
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


@router.post("/notifications/{notification_id}/retry", response_model=NotificationActionResponse)
async def retry_notification(
    notification_id: str,
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    notification = await repo.retry(notification_id)
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")
    await db.commit()
    return {
        "success": True,
        "notification_id": notification.id,
        "status": notification.status,
    }


@router.post("/notifications/{notification_id}/cancel", response_model=NotificationActionResponse)
async def cancel_notification(
    notification_id: str,
    db: AsyncSession = Depends(get_db),
):
    repo = NotificationRepository(db)
    notification = await repo.cancel(notification_id)
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")
    await db.commit()
    return {
        "success": True,
        "notification_id": notification.id,
        "status": notification.status,
    }


class SettingRequest(BaseModel):
    key: str
    value: str
    description: Optional[str] = None


class SettingOut(BaseModel):
    key: str
    value: str
    description: Optional[str] = None


@router.get("/settings", response_model=List[SettingOut])
async def list_settings(db: AsyncSession = Depends(get_db)):
    repo = SettingsRepository(db)
    from sqlalchemy import select
    from backend.app.models.settings import BotSetting

    stmt = select(BotSetting).order_by(BotSetting.key)
    result = await db.execute(stmt)
    settings = result.scalars().all()
    return [
        {
            "key": s.key,
            "value": s.value,
            "description": s.description,
        }
        for s in settings
    ]


@router.post("/settings", response_model=SettingOut)
async def set_setting(req: SettingRequest, db: AsyncSession = Depends(get_db)):
    repo = SettingsRepository(db)
    setting = await repo.set(req.key, req.value, req.description)
    await db.commit()
    return {
        "key": setting.key,
        "value": setting.value,
        "description": setting.description,
    }


@router.patch("/settings/{key}", response_model=SettingOut)
async def update_setting(
    key: str,
    req: SettingRequest,
    db: AsyncSession = Depends(get_db),
):
    repo = SettingsRepository(db)
    setting = await repo.set(key, req.value, req.description)
    await db.commit()
    return {
        "key": setting.key,
        "value": setting.value,
        "description": setting.description,
    }
