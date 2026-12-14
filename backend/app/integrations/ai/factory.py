import json
import logging
from typing import List, Optional
from backend.app.core.config import settings
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.fallback import FallbackAIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.integrations.ai.gemini import GeminiAIProvider
from backend.app.integrations.ai.openai_compatible import OpenAICompatibleProvider

logger = logging.getLogger(__name__)


def build_ai_provider(
    provider_name: str,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
    strict: bool = False,
    single_attempt: bool = False,
) -> AIProvider:
    name = provider_name.lower().strip()
    extra = {"strict": strict}
    if single_attempt:
        extra["max_retries"] = 1
    if name == "gemini":
        return GeminiAIProvider(api_key=api_key, model=model, strict=strict)
    if name == "deepseek":
        return OpenAICompatibleProvider(
            api_key=api_key,
            model=model or "deepseek-ai/DeepSeek-V4-Flash-0731",
            base_url=base_url or "https://inference.dahl.global/v1",
            provider_name="deepseek",
            **extra,
        )
    from backend.app.integrations.ai.catalog import PROVIDER_KINDS

    if name in ("gpt",) or (name in PROVIDER_KINDS and name not in ("gemini", "deepseek")):
        return OpenAICompatibleProvider(
            api_key=api_key,
            model=model,
            base_url=base_url,
            provider_name=name,
            **extra,
        )
    if name == "mock":
        return MockAIProvider()
    raise ValueError(f"Unknown AI provider '{provider_name}'")


def build_env_ai_provider() -> AIProvider:
    primary = build_ai_provider(
        provider_name=settings.AI_PROVIDER,
        api_key=settings.AI_API_KEY,
        model=settings.AI_MODEL,
        base_url=settings.AI_BASE_URL,
    )

    if not settings.AI_FALLBACK_PROVIDERS:
        return primary

    providers: List[AIProvider] = [primary]
    try:
        fallback_specs = json.loads(settings.AI_FALLBACK_PROVIDERS)
        if isinstance(fallback_specs, list):
            for spec in fallback_specs:
                if isinstance(spec, dict) and spec.get("provider"):
                    providers.append(
                        build_ai_provider(
                            provider_name=spec["provider"],
                            api_key=spec.get("api_key"),
                            model=spec.get("model"),
                            base_url=spec.get("base_url"),
                        )
                    )
    except Exception as e:
        logger.warning(f"Invalid AI_FALLBACK_PROVIDERS JSON, ignoring fallbacks: {e}")

    if len(providers) == 1:
        return primary
    return FallbackAIProvider(providers)


def get_ai_provider() -> AIProvider:
    """Runtime provider: dashboard-managed models first, environment config as backstop."""
    from backend.app.integrations.ai.dynamic import DynamicAIProvider

    return DynamicAIProvider(env_provider=build_env_ai_provider())
