import logging
from contextlib import contextmanager
from contextvars import ContextVar, Token
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.admin_resource import AdminResource
from backend.app.models.ai_usage import AIUsageLog
from backend.app.services.ai_errors import ErrorInfo, classify_error

logger = logging.getLogger(__name__)


@dataclass
class UsageContext:
    session: AsyncSession
    prompt_version: Optional[int] = None
    message_id: Optional[str] = None
    # Failures in this request that an admin has to act on (quota, key, retired model): see ai_alerts.
    problems: list = field(default_factory=list)


_usage_context: ContextVar[Optional[UsageContext]] = ContextVar("chirp_ai_usage_context", default=None)


@contextmanager
def ai_usage_scope(session: AsyncSession, message_id: Optional[str] = None):
    """Calls made inside are logged on this session, tagged with the WhatsApp message that caused them."""
    context = UsageContext(session=session, message_id=message_id)
    token: Token = _usage_context.set(context)
    try:
        yield context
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
    error: Optional[BaseException] = None, error_info: Optional[ErrorInfo] = None,
    attempts: Optional[int] = None, prompt_chars: Optional[int] = None,
) -> None:
    """Log one AI call: what for, how many tokens, how long and, when it failed, exactly why.

    Never raises: monitoring must not be the reason a message goes unanswered.
    """
    try:
        info = error_info or (classify_error(error) if error is not None else None)
        context = _usage_context.get()
        message_id = context.message_id if context else None
        if info is not None and context is not None and info.needs_action:
            context.problems.append((provider, model, info))
        if info is not None:
            logger.warning(
                "AI call failed provider=%s model=%s feature=%s category=%s http=%s attempts=%s latency_ms=%s "
                "tokens_in=%s message_id=%s detail=%s",
                provider, model, feature, info.category, info.http_status, attempts, latency_ms,
                input_tokens, message_id, info.message)
        else:
            logger.info(
                "AI call ok provider=%s model=%s feature=%s latency_ms=%s tokens_in=%s tokens_out=%s message_id=%s",
                provider, model, feature, latency_ms, input_tokens, output_tokens, message_id)

        row = AIUsageLog(
            provider=provider[:80], model=model[:160], feature=feature[:80], success=success,
            input_tokens=input_tokens, output_tokens=output_tokens, latency_ms=max(0, latency_ms),
            prompt_version=context.prompt_version if context else None,
            error_category=info.category if info else None, error_message=info.message[:400] if info else None,
            http_status=info.http_status if info else None, attempts=attempts, message_id=message_id,
            prompt_chars=prompt_chars,
        )
        if context is not None:
            row.cost_micros, row.cost_currency, row.pricing_version = await _price(
                context.session, provider, model, input_tokens, output_tokens)
            context.session.add(row)
            return
        # No request in progress (scheduler, dashboard agents): write on our own short session.
        from backend.app.core.database import async_session_maker
        async with async_session_maker() as session:
            row.cost_micros, row.cost_currency, row.pricing_version = await _price(
                session, provider, model, input_tokens, output_tokens)
            session.add(row)
            await session.commit()
    except Exception as exc:  # pragma: no cover - last line of defence
        logger.warning("Could not record AI usage (%s)", type(exc).__name__)


async def _price(session: AsyncSession, provider: str, model: str, input_tokens: Optional[int], output_tokens: Optional[int]):
    """(cost_micros, currency, pricing_version) from the admin-configured price list, or Nones."""
    if input_tokens is None or output_tokens is None:
        return None, None, None
    prices = (await session.execute(select(AdminResource).where(
        AdminResource.kind == "ai_pricing", AdminResource.status == "active"
    ).order_by(AdminResource.updated_at.desc()))).scalars().all()
    for price in prices:
        data: dict[str, Any] = price.data or {}
        if str(data.get("provider", "")).casefold() != provider.casefold() or str(data.get("model", "")).casefold() != model.casefold():
            continue
        try:
            currency = str(data.get("currency") or "").upper() or None
            if not currency:
                return None, None, price.version
            cost = Decimal(str(data["input_per_million"])) * input_tokens + Decimal(str(data["output_per_million"])) * output_tokens
            # Stored as millionths of the configured currency unit.
            return int(cost.quantize(Decimal("1"), rounding=ROUND_HALF_UP)), currency, price.version
        except (KeyError, ArithmeticError, ValueError):
            continue
    return None, None, None
