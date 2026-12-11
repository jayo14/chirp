"""Model discovery, probing, ranking and health tracking for dashboard-managed AI providers."""
import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Awaitable, Callable, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.crypto import decrypt_secret
from backend.app.integrations.ai import catalog
from backend.app.models.ai_provider import AIModel, AIProviderAccount

logger = logging.getLogger(__name__)

AUTO_ENABLE_PER_ACCOUNT = 3
PROBE_CANDIDATES = 6
COOLDOWN_BASE_SECONDS = 30
COOLDOWN_MAX_SECONDS = 15 * 60

# probe(account, model_id) -> latency_ms; raises on failure. Injectable for tests.
Prober = Callable[[AIProviderAccount, str], Awaitable[int]]
Lister = Callable[[AIProviderAccount], Awaitable[list[str]]]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: Optional[datetime]) -> Optional[datetime]:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def build_runtime_provider(account: AIProviderAccount, model_id: str):
    from backend.app.integrations.ai.factory import build_ai_provider

    return build_ai_provider(
        account.kind,
        api_key=decrypt_secret(account.api_key_encrypted),
        model=model_id,
        base_url=catalog.effective_base_url(account.kind, account.base_url),
        strict=True,
        single_attempt=True,
    )


async def default_lister(account: AIProviderAccount) -> list[str]:
    return await catalog.list_models(account.kind, decrypt_secret(account.api_key_encrypted), account.base_url)


async def default_prober(account: AIProviderAccount, model_id: str) -> int:
    provider = build_runtime_provider(account, model_id)
    started = time.perf_counter()
    result = await asyncio.wait_for(
        provider.classify_message("Connection check: homework due Friday for CSC 301.", False), timeout=25
    )
    if result is None:
        raise RuntimeError("Empty response")
    return round((time.perf_counter() - started) * 1000)


def _short_error(exc: Exception) -> str:
    return f"{type(exc).__name__}: {str(exc)[:200]}"[:300]


async def sync_account(
    session: AsyncSession,
    account: AIProviderAccount,
    *,
    lister: Lister = default_lister,
    prober: Prober = default_prober,
) -> AIProviderAccount:
    """Discover models for an account, probe the best candidates, and auto-select."""
    try:
        discovered = await lister(account)
    except Exception as exc:  # bad key, network, unsupported endpoint
        account.last_error = _short_error(exc)
        account.last_synced_at = _now()
        await session.flush()
        raise
    await session.refresh(account, ["models"])
    existing = {m.model_id: m for m in account.models}
    for model_id in discovered:
        row = existing.get(model_id)
        if row is None:
            row = AIModel(
                account_id=account.id, model_id=model_id, enabled=False, priority=10_000,
                consecutive_failures=0, success_count=0, failure_count=0,
            )
            account.models.append(row)
        row.score = catalog.score_model(model_id)
        row.supports_vision = catalog.supports_vision(model_id)
    await session.flush()

    candidates = sorted(
        (m for m in account.models if m.model_id in discovered and not m.manual),
        key=lambda m: -m.score,
    )
    # Always probe at least one vision model so image assignments can be routed.
    probe_set = candidates[:PROBE_CANDIDATES]
    if not any(m.supports_vision for m in probe_set):
        vision = next((m for m in candidates if m.supports_vision), None)
        if vision:
            probe_set.append(vision)

    async def run(model: AIModel) -> None:
        try:
            model.probe_latency_ms = await prober(account, model.model_id)
            model.probe_ok = True
            model.last_error = None
        except Exception as exc:
            model.probe_ok = False
            model.probe_latency_ms = None
            model.last_error = _short_error(exc)

    await asyncio.gather(*(run(m) for m in probe_set))

    for m in candidates:
        if m not in probe_set:
            m.enabled = False
    working = [m for m in probe_set if m.probe_ok]
    chosen = working[:AUTO_ENABLE_PER_ACCOUNT]
    vision_pick = next((m for m in working if m.supports_vision), None)
    if vision_pick and vision_pick not in chosen:
        chosen.append(vision_pick)
    for m in probe_set:
        m.enabled = m in chosen
    account.last_error = None if working else "No model passed the connection check"
    account.last_synced_at = _now()
    await session.flush()
    await auto_rank(session, only_auto=True)
    return account


async def auto_rank(session: AsyncSession, *, only_auto: bool = False) -> None:
    """Assign global priority by score (faster models win ties). Manual models keep their order."""
    rows = (await session.execute(select(AIModel))).scalars().all()
    if not only_auto:
        for m in rows:
            m.manual = False
    auto = [m for m in rows if not m.manual]
    manual = sorted((m for m in rows if m.manual), key=lambda m: m.priority)
    auto.sort(key=lambda m: (-m.score, m.probe_latency_ms if m.probe_latency_ms is not None else 10**9, m.model_id))
    for index, m in enumerate(manual + auto):
        m.priority = index
    await session.flush()


async def set_manual_order(session: AsyncSession, model_ids: list[str]) -> None:
    rows = {m.id: m for m in (await session.execute(select(AIModel))).scalars().all()}
    unknown = [i for i in model_ids if i not in rows]
    if unknown or len(set(model_ids)) != len(model_ids):
        raise ValueError("Order must list known models exactly once")
    ordered = [rows[i] for i in model_ids] + [m for i, m in rows.items() if i not in set(model_ids)]
    for index, m in enumerate(ordered):
        m.priority = index
        m.manual = True
    await session.flush()


async def routing_chain(session: AsyncSession, *, need_vision: bool = False, include_cooling: bool = False) -> list[AIModel]:
    """Enabled, healthy models of enabled accounts in priority order."""
    rows = (await session.execute(select(AIModel).order_by(AIModel.priority, AIModel.model_id))).scalars().all()
    now = _now()
    chain = []
    for m in rows:
        if not m.enabled or not m.account.enabled:
            continue
        if need_vision and not m.supports_vision:
            continue
        cooldown = _aware(m.cooldown_until)
        if not include_cooling and cooldown and cooldown > now:
            continue
        chain.append(m)
    return chain


async def record_result(session: AsyncSession, model: AIModel, ok: bool, error: Optional[Exception] = None) -> None:
    now = _now()
    model.last_used_at = now
    if ok:
        model.success_count = (model.success_count or 0) + 1
        model.consecutive_failures = 0
        model.cooldown_until = None
        model.last_error = None
    else:
        model.failure_count = (model.failure_count or 0) + 1
        model.consecutive_failures = (model.consecutive_failures or 0) + 1
        seconds = min(COOLDOWN_BASE_SECONDS * (2 ** (model.consecutive_failures - 1)), COOLDOWN_MAX_SECONDS)
        model.cooldown_until = now + timedelta(seconds=seconds)
        model.last_error = _short_error(error) if error else "Request failed"
    await session.flush()


async def probe_model(session: AsyncSession, model: AIModel, *, prober: Prober = default_prober) -> AIModel:
    try:
        model.probe_latency_ms = await prober(model.account, model.model_id)
        model.probe_ok = True
        model.last_error = None
        model.consecutive_failures = 0
        model.cooldown_until = None
    except Exception as exc:
        model.probe_ok = False
        model.probe_latency_ms = None
        model.last_error = _short_error(exc)
    await session.flush()
    return model
