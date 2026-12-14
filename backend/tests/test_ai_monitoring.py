"""Every AI call is logged: what for, how many tokens, and when it fails, exactly why."""
import json

import httpx
import pytest
from sqlalchemy import select

from backend.app.core.exceptions import AIExtractionException
from backend.app.integrations.ai.openai_compatible import OpenAICompatibleProvider
from backend.app.models.ai_usage import AIUsageLog
from backend.app.services.ai_usage_context import ai_usage_scope


def provider(**kw):
    return OpenAICompatibleProvider(
        api_key="test-key", model="test-model", base_url="https://ai.example.com/v1",
        provider_name="deepseek", strict=True, base_delay=0, **kw)


@pytest.fixture
def fake_http(monkeypatch):
    """Route the provider's HTTP calls to a handler instead of the network."""
    real = httpx.AsyncClient

    def install(handler):
        monkeypatch.setattr(
            "backend.app.integrations.ai.openai_compatible.httpx.AsyncClient",
            lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    return install


async def logged(session):
    return (await session.execute(select(AIUsageLog).order_by(AIUsageLog.created_at))).scalars().all()


GOOD = {"choices": [{"message": {"content": json.dumps({
    "is_assignment_candidate": True, "classification_type": "new_assignment", "confidence": 0.9})}}],
    "usage": {"prompt_tokens": 120, "completion_tokens": 30}}


@pytest.mark.asyncio
async def test_successful_call_logs_tokens_purpose_and_message(test_session, fake_http):
    fake_http(lambda request: httpx.Response(200, json=GOOD))
    with ai_usage_scope(test_session, message_id="wa-msg-1"):
        await provider().classify_message("CSC 301 assignment due friday")
    (row,) = await logged(test_session)
    assert row.success and row.feature == "assignment_classification" and row.message_id == "wa-msg-1"
    assert (row.input_tokens, row.output_tokens) == (120, 30)
    assert row.prompt_chars > 20 and row.error_category is None


@pytest.mark.asyncio
async def test_rate_limit_is_logged_with_cause_status_and_attempts(test_session, fake_http):
    fake_http(lambda request: httpx.Response(429, json={"error": {"message": "Rate limit reached"}}))
    with ai_usage_scope(test_session, message_id="wa-msg-2"):
        with pytest.raises(AIExtractionException):
            await provider().classify_message("hello")
    (row,) = await logged(test_session)
    assert not row.success and row.error_category == "rate_limited"
    assert row.http_status == 429 and row.attempts == 3 and row.message_id == "wa-msg-2"
    assert "Rate limit" in row.error_message


@pytest.mark.asyncio
async def test_exhausted_quota_and_retired_model_are_told_apart(test_session, fake_http):
    fake_http(lambda request: httpx.Response(402, json={"error": {"message": "Insufficient balance"}}))
    with ai_usage_scope(test_session):
        with pytest.raises(AIExtractionException):
            await provider().extract_assignment("CSC 301 assignment")
    fake_http(lambda request: httpx.Response(404, json={"error": {"message": "The model `test-model` does not exist"}}))
    with ai_usage_scope(test_session):
        with pytest.raises(AIExtractionException):
            await provider().extract_assignment("CSC 301 assignment")
    quota, retired = await logged(test_session)
    assert (quota.error_category, quota.http_status, quota.attempts) == ("quota_exhausted", 402, 1)
    assert (retired.error_category, retired.http_status) == ("model_unavailable", 404)
    assert quota.feature == retired.feature == "assignment_extraction"


@pytest.mark.asyncio
async def test_unusable_reply_still_counts_the_tokens_it_cost(test_session, fake_http):
    bad = {"choices": [{"message": {"content": "sorry, I cannot help"}}], "usage": {"prompt_tokens": 90, "completion_tokens": 12}}
    fake_http(lambda request: httpx.Response(200, json=bad))
    with ai_usage_scope(test_session):
        with pytest.raises(AIExtractionException):
            await provider().classify_message("hello")
    (row,) = await logged(test_session)
    assert not row.success and row.error_category == "bad_response"
    assert (row.input_tokens, row.output_tokens) == (90, 12), "a useless answer is still billed"


@pytest.mark.asyncio
async def test_missing_key_is_logged_as_not_configured(test_session):
    keyless = OpenAICompatibleProvider(api_key=None, model="m", base_url="https://x/v1", provider_name="deepseek", strict=True)
    with ai_usage_scope(test_session):
        with pytest.raises(AIExtractionException):
            await keyless.classify_message("hello")
    (row,) = await logged(test_session)
    assert row.error_category == "not_configured" and not row.success


@pytest.mark.asyncio
async def test_workflow_planning_tokens_are_logged_too(test_session, fake_http):
    plan = {"choices": [{"message": {"content": json.dumps({"steps": ["a"]})}}], "usage": {"prompt_tokens": 50, "completion_tokens": 5}}
    fake_http(lambda request: httpx.Response(200, json=plan))
    with ai_usage_scope(test_session):
        try:
            await provider().plan_workflow("do a thing", {"a": "action a"})
        except Exception:
            pass
    (row,) = await logged(test_session)
    assert row.feature == "workflow_planning" and row.input_tokens == 50
