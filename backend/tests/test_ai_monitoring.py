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


# ---- through the orchestrator --------------------------------------------------------------------------------------

from datetime import datetime, timezone
from unittest.mock import AsyncMock

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.assignment_detection.detection_service import DetectionService
from backend.app.services.assignment_extraction.extraction_service import ExtractionService
from backend.app.services.orchestrator import WhatsAppOrchestrator

ADMIN = "2348000000000@s.whatsapp.net"
_ids = iter(range(1000))


def group_msg(text):
    return IncomingWhatsAppWebhook(
        messageId=f"mon-{next(_ids)}", chatJid=settings.CLASS_GROUP_JID, senderJid="2348099999999@s.whatsapp.net",
        senderName="Ade", isGroup=True, timestamp=int(datetime.now(timezone.utc).timestamp()), text=text)


def bot_with(ai, gateway):
    return WhatsAppOrchestrator(
        detection_service=DetectionService(ai_provider=ai), extraction_service=ExtractionService(ai_provider=ai),
        gateway_client=gateway)


@pytest.mark.asyncio
async def test_exhausted_quota_alerts_admins_once_and_the_assignment_is_still_saved(test_session, mock_gateway_client, fake_http):
    fake_http(lambda request: httpx.Response(402, json={"error": {"message": "Insufficient balance"}}))
    bot = bot_with(provider(), mock_gateway_client)

    first = await bot.handle_incoming_message(group_msg("Assignment CSC 301: write a stack. Submit tomorrow 5pm"), test_session)
    second = await bot.handle_incoming_message(group_msg("Assignment MTH 201: exercises. Submit friday"), test_session)
    assert first["status"] == second["status"] == "queued_for_review", "no AI must not mean no assignment"

    texts = [c[1]["text"] for c in mock_gateway_client.send_text.call_args_list if c[1]["to"] == ADMIN]
    alerts = [t for t in texts if "AI problem" in t]
    assert len(alerts) == 1, "the same problem is reported once per cooldown"
    assert "quota or balance used up" in alerts[0] and "deepseek" in alerts[0] and "HTTP 402" in alerts[0]

    rows = await logged(test_session)
    assert rows and all(r.error_category == "quota_exhausted" for r in rows)
    assert all(r.message_id and r.message_id.startswith("mon-") for r in rows), "every call is tied to its WhatsApp message"


@pytest.mark.asyncio
async def test_a_hanging_ai_is_cut_off_and_recorded(test_session, mock_gateway_client, monkeypatch):
    import asyncio
    monkeypatch.setattr(settings, "AI_CALL_BUDGET_SECONDS", 0.05)

    async def hang(*a, **k):
        await asyncio.sleep(5)

    stuck = AsyncMock()
    stuck.classify_message.side_effect = hang
    stuck.extract_assignment.side_effect = hang
    res = await bot_with(stuck, mock_gateway_client).handle_incoming_message(
        group_msg("Assignment CSC 301: stacks, submit tomorrow"), test_session)
    assert res["status"] == "queued_for_review"
    rows = await logged(test_session)
    assert {r.error_category for r in rows} == {"budget_timeout"}
    assert {r.feature for r in rows} == {"assignment_classification", "assignment_extraction"}


def test_alert_text_is_readable_and_names_the_fix():
    from backend.app.services import ai_alerts
    from backend.app.services.ai_errors import ErrorInfo
    text = ai_alerts.build_alert([("gemini", "gemini-2.0", ErrorInfo("model_unavailable", 404, "gone"))])
    assert "model retired or not found" in text and "Choose a current model" in text and "gemini-2.0" in text


# ---- what the dashboard reads --------------------------------------------------------------------------------------

from httpx import ASGITransport, AsyncClient

from backend.app.core.database import get_db
from backend.app.main import app

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


@pytest.fixture
async def api(test_session):
    async def override_db():
        yield test_session
    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_usage_summary_shows_causes_models_and_recent_failures(api, test_session, fake_http):
    fake_http(lambda request: httpx.Response(200, json=GOOD))
    with ai_usage_scope(test_session, message_id="ok-1"):
        await provider().classify_message("CSC 301 assignment")
    fake_http(lambda request: httpx.Response(429, json={"error": {"message": "Rate limit reached"}}))
    with ai_usage_scope(test_session, message_id="bad-1"):
        with pytest.raises(AIExtractionException):
            await provider().classify_message("hello")
    await test_session.commit()

    summary = (await api.get("/api/v1/admin/ai-usage/summary?range=24h", headers=H)).json()
    assert summary["request_count"] == 2 and summary["failed_requests"] == 1
    assert summary["failures_by_cause"][0]["category"] == "rate_limited" and summary["failures_by_cause"][0]["count"] == 1
    (model,) = summary["by_model"]
    assert model["provider"] == "deepseek" and model["requests"] == 2 and model["failures"] == 1 and model["input_tokens"] == 120
    (failure,) = summary["recent_failures"]
    assert failure["http_status"] == 429 and failure["attempts"] == 3 and failure["message_id"] == "bad-1"

    only_failures = (await api.get("/api/v1/admin/ai-usage?error_category=rate_limited", headers=H)).json()
    assert len(only_failures["items"]) == 1 and only_failures["items"][0]["error_category"] == "rate_limited"
    by_message = (await api.get("/api/v1/admin/ai-usage?message_id=ok-1", headers=H)).json()
    assert len(by_message["items"]) == 1 and by_message["items"][0]["success"] is True


# ---- dashboard-tunable settings -------------------------------------------------------------

async def test_tunables_default_then_override(test_session):
    from backend.app.core.config import settings
    from backend.app.services import runtime_settings as rs
    from backend.app.repositories.settings_repo import SettingsRepository

    assert await rs.get(test_session, "FOLLOWUP_MERGE_SECONDS") == settings.FOLLOWUP_MERGE_SECONDS
    await SettingsRepository(test_session).set("tune.FOLLOWUP_MERGE_SECONDS", "90")
    assert await rs.get(test_session, "FOLLOWUP_MERGE_SECONDS") == 90
    await SettingsRepository(test_session).set("tune.FOLLOWUP_MERGE_SECONDS", "garbage")
    assert await rs.get(test_session, "FOLLOWUP_MERGE_SECONDS") == settings.FOLLOWUP_MERGE_SECONDS
    await SettingsRepository(test_session).set("tune.AI_CALL_BUDGET_SECONDS", "99999")  # out of range
    assert await rs.get(test_session, "AI_CALL_BUDGET_SECONDS") == settings.AI_CALL_BUDGET_SECONDS


def test_tunable_validation():
    import pytest
    from backend.app.services.runtime_settings import TUNABLES

    t = TUNABLES["AI_CALL_BUDGET_SECONDS"]
    assert t.parse("30") == 30
    for bad in ("1", "abc", "nan", "inf", None):
        with pytest.raises(ValueError):
            t.parse(bad)


async def test_alert_cooldown_is_configurable():
    from backend.app.services import ai_alerts

    ai_alerts.reset()
    assert ai_alerts._due("k", 3) is True
    assert ai_alerts._due("k", 3) is False
    assert ai_alerts._due("k", 0) is True  # cooldown 0 = always alert
