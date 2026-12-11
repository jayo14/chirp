from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.crypto import encrypt_secret, key_hint
from backend.app.core.database import get_db
from backend.app.core.security import require_role, verify_admin_auth
from backend.app.integrations.ai import catalog
from backend.app.models.ai_provider import AIModel, AIProviderAccount
from backend.app.services import ai_registry
from backend.app.services.admin_audit_service import actor_from_request, record_admin_event
from backend.app.services.rate_limit_service import configured_rate_limit

router = APIRouter(
    prefix="/api/v1/admin/ai",
    tags=["AI providers"],
    dependencies=[Depends(verify_admin_auth), Depends(configured_rate_limit("admin_api"))],
)
super_admin = [Depends(require_role("super_admin"))]


def _iso(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() if value else None


def model_out(m: AIModel) -> dict:
    cooldown = ai_registry._aware(m.cooldown_until)
    return {
        "id": m.id, "account_id": m.account_id, "model_id": m.model_id, "score": m.score,
        "supports_vision": m.supports_vision, "enabled": m.enabled, "priority": m.priority,
        "manual": m.manual, "probe_ok": m.probe_ok, "probe_latency_ms": m.probe_latency_ms,
        "last_error": m.last_error, "consecutive_failures": m.consecutive_failures,
        "cooling_down": bool(cooldown and cooldown > datetime.now(timezone.utc)),
        "cooldown_until": _iso(cooldown), "success_count": m.success_count,
        "failure_count": m.failure_count, "last_used_at": _iso(m.last_used_at),
    }


def account_out(a: AIProviderAccount) -> dict:
    models = sorted(a.models, key=lambda m: (m.priority, m.model_id))
    return {
        "id": a.id, "kind": a.kind, "label": catalog.PROVIDER_KINDS.get(a.kind, catalog.ProviderKind(a.kind, a.kind, None)).label,
        "name": a.name, "base_url": a.base_url, "key_hint": a.key_hint, "enabled": a.enabled,
        "last_synced_at": _iso(a.last_synced_at), "last_error": a.last_error,
        "models": [model_out(m) for m in models],
    }


class ProviderCreate(BaseModel):
    kind: str
    name: Optional[str] = Field(default=None, max_length=120)
    api_key: str = Field(min_length=8, max_length=500)
    base_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("kind")
    @classmethod
    def known_kind(cls, v: str) -> str:
        if v not in catalog.PROVIDER_KINDS:
            raise ValueError("Unsupported provider kind")
        return v


class ProviderUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    enabled: Optional[bool] = None
    api_key: Optional[str] = Field(default=None, min_length=8, max_length=500)
    base_url: Optional[str] = Field(default=None, max_length=500)


class ModelUpdate(BaseModel):
    enabled: Optional[bool] = None


class OrderRequest(BaseModel):
    model_ids: List[str] = Field(max_length=500)


def _validated_base(kind: str, base_url: Optional[str]) -> Optional[str]:
    try:
        base = catalog.validate_base_url(base_url)
        catalog.effective_base_url(kind, base)
        return base
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


async def _get_account(db: AsyncSession, account_id: str) -> AIProviderAccount:
    account = await db.get(AIProviderAccount, account_id)
    if account is None:
        raise HTTPException(404, "Provider not found")
    return account


async def _get_model(db: AsyncSession, model_id: str) -> AIModel:
    model = await db.get(AIModel, model_id)
    if model is None:
        raise HTTPException(404, "Model not found")
    return model


@router.get("/catalog")
async def provider_catalog():
    return [
        {"kind": k.kind, "label": k.label, "base_url": k.base_url, "needs_base_url": k.needs_base_url}
        for k in catalog.PROVIDER_KINDS.values()
    ]


@router.get("/providers")
async def list_providers(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(AIProviderAccount).order_by(AIProviderAccount.created_at))).scalars().all()
    return [account_out(a) for a in rows]


@router.get("/routing")
async def routing_preview(db: AsyncSession = Depends(get_db)):
    chain = await ai_registry.routing_chain(db, include_cooling=True)
    return {
        "chain": [{**model_out(m), "provider": m.account.name, "kind": m.account.kind} for m in chain],
        "vision_ready": any(m.supports_vision for m in chain),
    }


@router.post("/providers", status_code=201, dependencies=super_admin)
async def add_provider(body: ProviderCreate, request: Request, db: AsyncSession = Depends(get_db)):
    base = _validated_base(body.kind, body.base_url)
    label = catalog.PROVIDER_KINDS[body.kind].label
    account = AIProviderAccount(
        kind=body.kind, name=(body.name or label).strip() or label, base_url=base,
        api_key_encrypted=encrypt_secret(body.api_key), key_hint=key_hint(body.api_key), enabled=True,
    )
    db.add(account)
    await db.flush()
    try:
        await ai_registry.sync_account(db, account)
    except Exception:
        await db.rollback()
        raise HTTPException(
            502, "Could not list models with this API key. Check the key, base URL and provider availability."
        ) from None
    await record_admin_event(db, actor=actor_from_request(request), action="ai.provider_added",
        entity_type="ai_provider", entity_id=account.id, details={"kind": account.kind})
    await db.commit()
    await db.refresh(account)
    return account_out(account)


@router.patch("/providers/{account_id}", dependencies=super_admin)
async def update_provider(account_id: str, body: ProviderUpdate, request: Request, db: AsyncSession = Depends(get_db)):
    account = await _get_account(db, account_id)
    resync = False
    if body.name is not None:
        account.name = body.name.strip() or account.name
    if body.enabled is not None:
        account.enabled = body.enabled
    if body.base_url is not None:
        account.base_url = _validated_base(account.kind, body.base_url)
        resync = True
    if body.api_key is not None:
        account.api_key_encrypted = encrypt_secret(body.api_key)
        account.key_hint = key_hint(body.api_key)
        resync = True
    if resync:
        try:
            await ai_registry.sync_account(db, account)
        except Exception:
            await db.rollback()
            raise HTTPException(502, "Could not list models with these credentials.") from None
    await record_admin_event(db, actor=actor_from_request(request), action="ai.provider_updated",
        entity_type="ai_provider", entity_id=account.id, details={"fields": sorted(body.model_dump(exclude_none=True).keys())})
    await db.commit()
    await db.refresh(account)
    return account_out(account)


@router.delete("/providers/{account_id}", dependencies=super_admin)
async def delete_provider(account_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    account = await _get_account(db, account_id)
    await db.delete(account)
    await record_admin_event(db, actor=actor_from_request(request), action="ai.provider_removed",
        entity_type="ai_provider", entity_id=account_id)
    await db.commit()
    return {"deleted": True}


@router.post("/providers/{account_id}/sync", dependencies=super_admin)
async def sync_provider(account_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    account = await _get_account(db, account_id)
    try:
        await ai_registry.sync_account(db, account)
    except Exception:
        await db.commit()  # keep last_error for display
        raise HTTPException(502, "Model discovery failed. See the provider's last error.") from None
    await record_admin_event(db, actor=actor_from_request(request), action="ai.provider_synced",
        entity_type="ai_provider", entity_id=account.id)
    await db.commit()
    await db.refresh(account)
    return account_out(account)


@router.patch("/models/{model_row_id}", dependencies=super_admin)
async def update_model(model_row_id: str, body: ModelUpdate, request: Request, db: AsyncSession = Depends(get_db)):
    model = await _get_model(db, model_row_id)
    if body.enabled is not None:
        model.enabled = body.enabled
        model.manual = True
        if body.enabled:
            model.cooldown_until = None
            model.consecutive_failures = 0
    await record_admin_event(db, actor=actor_from_request(request), action="ai.model_updated",
        entity_type="ai_model", entity_id=model.id, details={"enabled": model.enabled})
    await db.commit()
    return model_out(model)


@router.post("/models/{model_row_id}/test", dependencies=super_admin)
async def test_model(model_row_id: str, db: AsyncSession = Depends(get_db)):
    model = await _get_model(db, model_row_id)
    await ai_registry.probe_model(db, model)
    await db.commit()
    return model_out(model)


@router.put("/models/order", dependencies=super_admin)
async def reorder_models(body: OrderRequest, request: Request, db: AsyncSession = Depends(get_db)):
    try:
        await ai_registry.set_manual_order(db, body.model_ids)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    await record_admin_event(db, actor=actor_from_request(request), action="ai.model_order_updated",
        entity_type="ai_model", details={"count": len(body.model_ids)})
    await db.commit()
    return await routing_preview(db)


@router.post("/models/auto-rank", dependencies=super_admin)
async def auto_rank_models(request: Request, db: AsyncSession = Depends(get_db)):
    await ai_registry.auto_rank(db)
    await record_admin_event(db, actor=actor_from_request(request), action="ai.models_auto_ranked", entity_type="ai_model")
    await db.commit()
    return await routing_preview(db)
