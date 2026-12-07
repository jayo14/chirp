import logging
import asyncio
from typing import List, Optional
from backend.app.core.config import settings
from backend.app.core.exceptions import AIExtractionException
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo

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
        errors: List[str] = []
        for idx, provider in enumerate(self.providers):
            name = type(provider).__name__
            try:
                return await fn(provider, *args, **kwargs)
            except Exception as e:
                logger.warning(f"AI provider {name} (index {idx}) failed: {e}")
                errors.append(f"{name}: {e}")
                if idx < len(self.providers) - 1 and self.delay_between > 0:
                    await asyncio.sleep(self.delay_between)
        # Emergency fallback: mock provider so the bot never goes dark
        logger.warning("All AI providers failed; using mock emergency fallback")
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
