import logging
import asyncio
import time
from typing import List, Optional
from backend.app.core.config import settings
from backend.app.core.exceptions import AIExtractionException
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.services import ai_errors
from backend.app.services.ai_usage_context import record_ai_provider_call, runtime_fallback_order

logger = logging.getLogger(__name__)


# When every provider has just failed, skip the AI for a while instead of making each message wait through the
# retries and timeouts again (that is what made replies take a minute). Shared by all instances.
_BREAKER_SECONDS = 120.0
_TOTAL_BUDGET_SECONDS = 25.0
_down_until = 0.0


def reset_breaker() -> None:
    global _down_until
    _down_until = 0.0


class FallbackAIProvider(AIProvider):
    """Tries an ordered list of AI providers, failing over on any error."""

    def __init__(self, providers: List[AIProvider], delay_between: float = 1.0):
        if not providers:
            raise ValueError("FallbackAIProvider requires at least one provider")
        self.providers = providers
        self.delay_between = delay_between
        self._emergency_fallback = MockAIProvider()

    async def _try_providers(self, fn, *args, **kwargs):
        global _down_until
        if settings.AI_PROVIDER.lower() != "mock" and time.monotonic() < _down_until:
            await record_ai_provider_call(
                provider="chain", model="-", feature="chain", success=False, latency_ms=0,
                error_info=ai_errors.ErrorInfo(ai_errors.CIRCUIT_OPEN, message="Skipped: every provider failed moments ago"))
            raise AIExtractionException("AI providers are temporarily unavailable")
        try:
            return await asyncio.wait_for(self._run_chain(fn, *args, **kwargs), timeout=_TOTAL_BUDGET_SECONDS)
        except asyncio.TimeoutError:
            logger.warning("AI providers did not answer within %ss; skipping them for %ss", _TOTAL_BUDGET_SECONDS, _BREAKER_SECONDS)
            _down_until = time.monotonic() + _BREAKER_SECONDS
            await record_ai_provider_call(
                provider="chain", model="-", feature="chain", success=False, latency_ms=round(_TOTAL_BUDGET_SECONDS * 1000),
                error_info=ai_errors.ErrorInfo(ai_errors.BUDGET_TIMEOUT, message=f"No provider answered within {_TOTAL_BUDGET_SECONDS:g}s"))
            raise AIExtractionException("AI providers timed out")
        except AIExtractionException:
            _down_until = time.monotonic() + _BREAKER_SECONDS
            raise

    async def _run_chain(self, fn, *args, **kwargs):
        providers = list(self.providers)
        saved_order = await runtime_fallback_order()
        if saved_order and len(providers) > 1:
            primary, fallbacks = providers[0], providers[1:]
            def key(provider):
                name = getattr(provider, "provider_name", None) or type(provider).__name__.replace("AIProvider", "").casefold()
                model = getattr(provider, "model", "")
                return f"{name.casefold()}:{model}"
            by_key = {key(provider): provider for provider in fallbacks}
            ordered = [by_key[item] for item in saved_order if item in by_key]
            ordered.extend(provider for provider in fallbacks if provider not in ordered)
            providers = [primary, *ordered]
        for idx, provider in enumerate(providers):
            name = type(provider).__name__
            try:
                return await fn(provider, *args, **kwargs)
            except Exception as e:
                logger.warning("AI provider %s (index %s) failed (%s)", name, idx, type(e).__name__)
                if idx < len(providers) - 1 and self.delay_between > 0:
                    await asyncio.sleep(self.delay_between)
        if settings.AI_PROVIDER.lower() != "mock":
            raise AIExtractionException("All configured AI providers failed")
        logger.warning("All AI providers failed; using the configured mock provider")
        return await fn(self._emergency_fallback, *args, **kwargs)

    async def classify_message(
        self,
        text: str,
        has_media: bool = False,
    ) -> AssignmentClassification:
        return await self._try_providers(
            lambda p, t, h: p.classify_message(text=t, has_media=h), text, has_media
        )

    async def extract_assignment(
        self,
        text: str,
        media_base64: Optional[str] = None,
        mime_type: Optional[str] = None,
        extracted_doc_text: Optional[str] = None,
    ) -> ExtractedAssignmentInfo:
        return await self._try_providers(
            lambda p, t, m, mt, edt: p.extract_assignment(
                text=t, media_base64=m, mime_type=mt, extracted_doc_text=edt
            ),
            text,
            media_base64,
            mime_type,
            extracted_doc_text,
        )

    async def plan_workflow(self, goal: str, actions: dict[str, str]) -> list[str]:
        return await self._try_providers(lambda p, g, a: p.plan_workflow(g, a), goal, actions)

    async def generate_text(self, prompt: str) -> str:
        # Outside the message-handling breaker: a slow draft must not pause assignment capture.
        for provider in self.providers:
            try:
                return await provider.generate_text(prompt)
            except Exception as e:
                logger.warning("AI provider %s could not write text (%s)", type(provider).__name__, type(e).__name__)
        raise AIExtractionException("All configured AI providers failed")
