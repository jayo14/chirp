import json
import pytest
from unittest.mock import AsyncMock, MagicMock

from backend.app.core.config import settings
from backend.app.core.exceptions import AIExtractionException
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.factory import build_env_ai_provider as get_ai_provider
from backend.app.integrations.ai.fallback import FallbackAIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.integrations.ai.openai_compatible import OpenAICompatibleProvider


def test_factory_builds_deepseek_with_defaults(monkeypatch):
    monkeypatch.setattr(settings, "AI_PROVIDER", "deepseek")
    monkeypatch.setattr(settings, "AI_API_KEY", "dahl_test_key")
    monkeypatch.setattr(settings, "AI_MODEL", "deepseek-ai/DeepSeek-V4-Flash-0731")
    monkeypatch.setattr(settings, "AI_BASE_URL", "https://inference.dahl.global/v1")

    provider = get_ai_provider()
    assert isinstance(provider, OpenAICompatibleProvider)
    assert provider.provider_name == "deepseek"
    assert provider.base_url == "https://inference.dahl.global/v1"
    assert provider.model == "deepseek-ai/DeepSeek-V4-Flash-0731"
    assert provider.api_key == "dahl_test_key"


def test_factory_builds_fallback_chain(monkeypatch):
    monkeypatch.setattr(settings, "AI_PROVIDER", "deepseek")
    monkeypatch.setattr(settings, "AI_API_KEY", "dahl_test_key")
    monkeypatch.setattr(
        settings,
        "AI_FALLBACK_PROVIDERS",
        json.dumps([
            {"provider": "gemini", "model": "gemini-2.5-flash", "api_key": "gem_key"},
            {"provider": "mock"},
        ]),
    )

    provider = get_ai_provider()
    assert isinstance(provider, FallbackAIProvider)
    assert len(provider.providers) == 3
    assert isinstance(provider.providers[0], OpenAICompatibleProvider)
    assert isinstance(provider.providers[2], MockAIProvider)


@pytest.mark.asyncio
async def test_fallback_provider_fails_over_on_error():
    failing = MagicMock(spec=AIProvider)
    failing.classify_message = AsyncMock(side_effect=AIExtractionException("rate limited"))
    failing.extract_assignment = AsyncMock(side_effect=AIExtractionException("timeout"))

    fallback = FallbackAIProvider([failing, MockAIProvider()])

    cls_res = await fallback.classify_message("Assignment: CSC 301 due Friday")
    assert cls_res.is_assignment_candidate is True

    ext_res = await fallback.extract_assignment("Assignment: CSC 301 due Friday")
    assert ext_res.course_code == "CSC 301"


@pytest.mark.asyncio
async def test_fallback_provider_uses_mock_when_all_fail():
    failing1 = MagicMock(spec=AIProvider)
    failing1.classify_message = AsyncMock(side_effect=RuntimeError("err1"))
    failing2 = MagicMock(spec=AIProvider)
    failing2.classify_message = AsyncMock(side_effect=RuntimeError("err2"))

    fallback = FallbackAIProvider([failing1, failing2])

    cls_res = await fallback.classify_message("test")
    assert cls_res.is_assignment_candidate is False  # mock says ordinary conversation


async def test_mock_fallback_only_when_mock_is_configured(monkeypatch):
    import pytest
    from backend.app.core.config import settings
    from backend.app.integrations.ai.dynamic import DynamicAIProvider

    class Broken:
        async def classify_message(self, **kw):
            raise RuntimeError("down")

    provider = DynamicAIProvider(env_provider=Broken(), session_factory=lambda: (_ for _ in ()).throw(RuntimeError("no db")))
    for env in ("production", "development"):  # a real provider failing is never papered over, in any environment
        monkeypatch.setattr(settings, "APP_ENV", env)
        monkeypatch.setattr(settings, "AI_PROVIDER", "openai_compatible")
        with pytest.raises(RuntimeError):
            await provider.classify_message("hi")
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")
    assert (await provider.classify_message("hi")) is not None


@pytest.mark.asyncio
async def test_providers_known_to_be_down_are_skipped_instead_of_waited_on(monkeypatch):
    monkeypatch.setattr("backend.app.core.config.settings.AI_PROVIDER", "gemini")
    failing = MagicMock(spec=AIProvider)
    failing.classify_message = AsyncMock(side_effect=AIExtractionException("down"))
    fallback = FallbackAIProvider([failing], delay_between=0)

    with pytest.raises(AIExtractionException):
        await fallback.classify_message("hello")
    assert failing.classify_message.await_count == 1

    # The next message fails at once, without another round of retries and timeouts.
    with pytest.raises(AIExtractionException):
        await fallback.classify_message("hello again")
    assert failing.classify_message.await_count == 1


@pytest.mark.asyncio
async def test_a_slow_provider_chain_is_cut_off(monkeypatch):
    import asyncio
    monkeypatch.setattr("backend.app.core.config.settings.AI_PROVIDER", "gemini")
    monkeypatch.setattr("backend.app.integrations.ai.fallback._TOTAL_BUDGET_SECONDS", 0.05)

    async def hang(*a, **k):
        await asyncio.sleep(5)

    slow = MagicMock(spec=AIProvider)
    slow.classify_message = AsyncMock(side_effect=hang)
    with pytest.raises(AIExtractionException):
        await FallbackAIProvider([slow], delay_between=0).classify_message("hello")
