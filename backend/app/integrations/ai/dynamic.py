"""AI provider that routes across dashboard-managed models in priority order with failover."""
import logging
from typing import Awaitable, Callable, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.services import ai_registry

logger = logging.getLogger(__name__)

SessionFactory = Callable[[], AsyncSession]
ProviderBuilder = Callable[[object, str], AIProvider]


class DynamicAIProvider(AIProvider):
    """Tries enabled models by priority (skipping ones cooling down after failures).

    Order of attempts: dashboard models -> environment-configured provider (legacy) -> mock (only when AI_PROVIDER=mock is set explicitly).
    Otherwise the error propagates so the orchestrator queues the message for manual review
    instead of publishing fabricated extractions. Image/PDF inputs only go to vision-capable models.
    """

    def __init__(
        self,
        env_provider: AIProvider,
        session_factory: Optional[SessionFactory] = None,
        provider_builder: ProviderBuilder = ai_registry.build_runtime_provider,
    ):
        if session_factory is None:
            from backend.app.core.database import async_session_maker

            session_factory = async_session_maker
        self.session_factory = session_factory
        self.env_provider = env_provider
        self.provider_builder = provider_builder
        self._emergency = MockAIProvider()

    async def _candidates(self, need_vision: bool) -> list[tuple[str, str, object]]:
        try:
            async with self.session_factory() as session:
                chain = await ai_registry.routing_chain(session, need_vision=need_vision)
                return [(m.id, m.model_id, m.account) for m in chain]
        except Exception as exc:
            logger.warning("Could not load AI routing chain (%s); using environment provider", type(exc).__name__)
            return []

    async def _record(self, model_row_id: str, ok: bool, error: Optional[Exception]) -> None:
        try:
            async with self.session_factory() as session:
                from backend.app.models.ai_provider import AIModel

                row = await session.get(AIModel, model_row_id)
                if row is not None:
                    await ai_registry.record_result(session, row, ok, error)
                    await session.commit()
        except Exception as exc:  # health bookkeeping must never break a request
            logger.warning("Could not record AI model health (%s)", type(exc).__name__)

    async def _run(self, call: Callable[[AIProvider], Awaitable], need_vision: bool):
        for row_id, model_id, account in await self._candidates(need_vision):
            try:
                provider = self.provider_builder(account, model_id)
                result = await call(provider)
            except Exception as exc:
                logger.warning("AI model %s/%s failed (%s); failing over", account.kind, model_id, type(exc).__name__)
                await self._record(row_id, False, exc)
                continue
            await self._record(row_id, True, None)
            return result
        try:
            return await call(self.env_provider)
        except Exception as exc:
            if settings.AI_PROVIDER.lower() != "mock":
                logger.error("All AI providers failed (%s); no mock fallback unless AI_PROVIDER=mock", type(exc).__name__)
                raise
            logger.warning("Environment AI provider failed (%s); using the configured mock provider", type(exc).__name__)
            return await call(self._emergency)

    async def classify_message(self, text: str, has_media: bool = False) -> AssignmentClassification:
        return await self._run(lambda p: p.classify_message(text=text, has_media=has_media), need_vision=False)

    async def extract_assignment(
        self,
        text: str,
        media_base64: Optional[str] = None,
        mime_type: Optional[str] = None,
        extracted_doc_text: Optional[str] = None,
    ) -> ExtractedAssignmentInfo:
        need_vision = bool(media_base64 and mime_type and (mime_type.startswith("image/") or mime_type == "application/pdf"))
        return await self._run(
            lambda p: p.extract_assignment(
                text=text, media_base64=media_base64, mime_type=mime_type, extracted_doc_text=extracted_doc_text
            ),
            need_vision=need_vision,
        )

    async def plan_workflow(self, goal: str, actions: dict[str, str]) -> list[str]:
        return await self._run(lambda p: p.plan_workflow(goal, actions), need_vision=False)

    async def generate_text(self, prompt: str) -> str:
        return await self._run(lambda p: p.generate_text(prompt), need_vision=False)
