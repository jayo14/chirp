from contextlib import contextmanager
from contextvars import ContextVar, Token
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.admin_resource import AdminResource
from backend.app.models.ai_usage import AIUsageLog


@dataclass
class UsageContext:
    session: AsyncSession
    prompt_version: Optional[int] = None


_usage_context: ContextVar[Optional[UsageContext]] = ContextVar("chirp_ai_usage_context", default=None)


@contextmanager
def ai_usage_scope(session: AsyncSession):
    token: Token = _usage_context.set(UsageContext(session=session))
    try:
        yield
    finally:
        _usage_context.reset(token)


async def apply_admin_prompt(prompt_key: str, default_prompt: str) -> str:
    context = _usage_context.get()
    if context is None:
        return default_prompt
    context.prompt_version = None
    rows = (await context.session.execute(select(AdminResource).where(
        AdminResource.kind == "ai_prompts", AdminResource.status == "active"
    ).order_by(AdminResource.updated_at.desc()))).scalars().all()
    for row in rows:
        if (row.data or {}).get("prompt_key") == prompt_key:
            context.prompt_version = row.version
            instructions = (row.data or {}).get("content", "")
            if isinstance(instructions, str) and instructions.strip():
                return f"{default_prompt}\n\nAdditional administrator instructions:\n{instructions.strip()}"
            break
    return default_prompt


async def runtime_fallback_order() -> Optional[list[str]]:
    context = _usage_context.get()
    if context is None:
        return None
    rows = (await context.session.execute(select(AdminResource).where(
        AdminResource.kind == "ai_provider_order", AdminResource.status == "active"
    ).order_by(AdminResource.updated_at.desc()))).scalars().all()
    for row in rows:
        providers = (row.data or {}).get("providers")
        if isinstance(providers, list) and all(isinstance(item, str) for item in providers):
            return providers
    return None


async def feature_is_enabled(session: AsyncSession, flag: str, default: bool = True) -> bool:
    rows = (await session.execute(select(AdminResource).where(
        AdminResource.kind == "feature_flags", AdminResource.name == flag
    ).order_by(AdminResource.updated_at.desc()))).scalars().all()
    if not rows:
        return default
    return rows[0].status == "enabled"


async def record_ai_provider_call(
    *, provider: str, model: str, feature: str, success: bool, latency_ms: int,
    input_tokens: Optional[int] = None, output_tokens: Optional[int] = None,
) -> None:
    context = _usage_context.get()
    if context is None:
        return
    cost_micros = None
    currency = None
    pricing_version = None
    if input_tokens is not None and output_tokens is not None:
        prices = (await context.session.execute(select(AdminResource).where(
            AdminResource.kind == "ai_pricing", AdminResource.status == "active"
        ).order_by(AdminResource.updated_at.desc()))).scalars().all()
        for price in prices:
            data: dict[str, Any] = price.data or {}
            if str(data.get("provider", "")).casefold() != provider.casefold() or str(data.get("model", "")).casefold() != model.casefold():
                continue
            try:
                input_price = Decimal(str(data["input_per_million"]))
                output_price = Decimal(str(data["output_per_million"]))
                currency = str(data.get("currency") or "").upper() or None
                pricing_version = price.version
                if currency:
                    # Store millionths of the configured currency unit.
                    cost = (input_price * input_tokens + output_price * output_tokens)
                    cost_micros = int(cost.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
                break
            except (KeyError, ArithmeticError, ValueError):
                continue
    context.session.add(AIUsageLog(
        provider=provider[:80], model=model[:160], feature=feature[:80], success=success,
        input_tokens=input_tokens, output_tokens=output_tokens, latency_ms=max(0, latency_ms),
        cost_micros=cost_micros, cost_currency=currency, pricing_version=pricing_version,
        prompt_version=context.prompt_version,
    ))
