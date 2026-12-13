import logging
import asyncio
from typing import List, Optional
from backend.app.core.config import settings
from backend.app.core.exceptions import AIExtractionException
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.services.ai_usage_context import runtime_fallback_order

logger = logging.getLogger(__name__)


class FallbackAIProvider(AIProvider):
    """Tries an ordered list of AI providers, failing over on any error."""

    def __init__(self, providers: List[AIProvider], delay_between: float = 1.0):
        if not providers:
            raise ValueError("FallbackAIProvider requires at least one provider")
        self.providers = providers
        self.delay_between = delay_between
        self._emergency_fallback = MockAIProvider()

    async def _try_providers(self, fn, *args, **kwargs):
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
        if settings.APP_ENV.lower() == "production":
            raise AIExtractionException("All configured AI providers failed")
        logger.warning("All AI providers failed; using mock emergency fallback (non-production only)")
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
