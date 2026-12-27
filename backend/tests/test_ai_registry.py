import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, AsyncSession

from backend.app.core.config import settings
from backend.app.core.crypto import decrypt_secret, encrypt_secret
from backend.app.core.database import get_db
from backend.app.integrations.ai import catalog
from backend.app.integrations.ai.dynamic import DynamicAIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.main import app
from backend.app.models.ai_provider import AIModel, AIProviderAccount
from backend.app.services import ai_registry

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


def test_secret_roundtrip_and_hint():
    token = encrypt_secret("sk-secret-1234")
    assert "sk-secret" not in token
    assert decrypt_secret(token) == "sk-secret-1234"


def test_ranking_prefers_balanced_current_models_and_skips_non_chat():
    ids = ["gpt-4o-mini", "gpt-3.5-turbo", "gemini-2.5-flash", "llama-3.1-8b-instant", "gemini-2.5-flash-preview-05-20"]
    ranked = sorted(ids, key=lambda i: -catalog.score_model(i))
    assert ranked[0] in {"gpt-4o-mini", "gemini-2.5-flash"}
    assert ranked[-1] == "llama-3.1-8b-instant" or ranked.index("llama-3.1-8b-instant") >= 3
    assert catalog.score_model("gemini-2.5-flash") > catalog.score_model("gemini-2.5-flash-preview-05-20")
    for bad in ["text-embedding-3-small", "whisper-1", "gpt-4o-realtime-preview", "dall-e-3", "gemini-2.5-flash-image"]:
        assert not catalog.is_usable_chat_model(bad)
    assert catalog.supports_vision("gpt-4o") and not catalog.supports_vision("deepseek-chat")


async def _account(session, kind="openai", name="A"):
    account = AIProviderAccount(kind=kind, name=name, api_key_encrypted=encrypt_secret("key-12345678"), key_hint="…5678", enabled=True)
    session.add(account)
    await session.flush()
    return account


@pytest.mark.asyncio
async def test_sync_discovers_probes_and_selects_best(test_session):
    account = await _account(test_session)

    async def lister(_):
        return ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo", "gpt-4.1-mini", "o3-mini"]

    async def prober(_, model_id):
        if model_id == "gpt-4.1-mini":
            raise RuntimeError("model not accessible")
        return 120

    await ai_registry.sync_account(test_session, account, lister=lister, prober=prober)
    by_id = {m.model_id: m for m in account.models}
    assert by_id["gpt-4.1-mini"].probe_ok is False and not by_id["gpt-4.1-mini"].enabled
    assert by_id["gpt-4o-mini"].enabled
    enabled = [m for m in account.models if m.enabled]
    assert 1 <= len(enabled) <= ai_registry.AUTO_ENABLE_PER_ACCOUNT + 1
    chain = await ai_registry.routing_chain(test_session)
    assert chain[0].model_id == "gpt-4o-mini"
    assert [m.priority for m in chain] == sorted(m.priority for m in chain)


@pytest.mark.asyncio
async def test_failed_key_marks_account_error(test_session):
    account = await _account(test_session)

    async def lister(_):
        raise RuntimeError("401 unauthorized")

    with pytest.raises(RuntimeError):
        await ai_registry.sync_account(test_session, account, lister=lister)
    assert "401" in account.last_error


@pytest.mark.asyncio
async def test_manual_order_survives_resync_and_auto_rank_resets(test_session):
    account = await _account(test_session)

    async def lister(_):
        return ["gpt-4o-mini", "gemini-2.5-flash"]

    async def prober(_, __):
        return 50

    await ai_registry.sync_account(test_session, account, lister=lister, prober=prober)
    ids = {m.model_id: m.id for m in account.models}
    await ai_registry.set_manual_order(test_session, [ids["gemini-2.5-flash"], ids["gpt-4o-mini"]])
    await ai_registry.sync_account(test_session, account, lister=lister, prober=prober)
    chain = await ai_registry.routing_chain(test_session)
    assert chain[0].model_id == "gemini-2.5-flash"
    await ai_registry.auto_rank(test_session)
    chain = await ai_registry.routing_chain(test_session)
    assert chain[0].model_id == "gpt-4o-mini"


@pytest.mark.asyncio
async def test_dynamic_provider_fails_over_and_cools_down(test_engine, test_session):
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    account = await _account(test_session)
    good = AIModel(account_id=account.id, model_id="good", enabled=True, priority=2, score=1)
    bad = AIModel(account_id=account.id, model_id="bad", enabled=True, priority=1, score=2)
    test_session.add_all([good, bad])
    await test_session.commit()

    calls = []

    class Boom(MockAIProvider):
        async def classify_message(self, text, has_media=False):
            calls.append("bad")
            raise RuntimeError("429")

    class Fine(MockAIProvider):
        async def classify_message(self, text, has_media=False):
            calls.append("good")
            return await super().classify_message(text, has_media)

    provider = DynamicAIProvider(
        env_provider=MockAIProvider(), session_factory=factory,
        provider_builder=lambda acct, model_id: Boom() if model_id == "bad" else Fine(),
    )
    result = await provider.classify_message("Assignment: CSC 301 due Friday")
    assert result.is_assignment_candidate and calls == ["bad", "good"]

    calls.clear()
    await provider.classify_message("Assignment: CSC 301 due Friday")
    assert calls == ["good"]  # bad model is cooling down, skipped
    async with factory() as s:
        row = await s.get(AIModel, bad.id)
        assert row.consecutive_failures == 1 and row.cooldown_until is not None and "429" in row.last_error


@pytest.mark.asyncio
async def test_dynamic_provider_falls_back_to_env_then_mock(test_engine):
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    provider = DynamicAIProvider(env_provider=MockAIProvider(), session_factory=factory)
    result = await provider.classify_message("Assignment: CSC 301 due Friday")
    assert result.is_assignment_candidate


@pytest.mark.asyncio
async def test_image_requests_only_use_vision_models(test_engine, test_session):
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    account = await _account(test_session)
    test_session.add_all([
        AIModel(account_id=account.id, model_id="text-only", enabled=True, priority=1, supports_vision=False, score=1),
        AIModel(account_id=account.id, model_id="sees", enabled=True, priority=2, supports_vision=True, score=1),
    ])
    await test_session.commit()
    used = []

    class Rec(MockAIProvider):
        def __init__(self, name):
            self.name = name

        async def extract_assignment(self, text, media_base64=None, mime_type=None, extracted_doc_text=None):
            used.append(self.name)
            return await super().extract_assignment(text, media_base64, mime_type, extracted_doc_text)

    provider = DynamicAIProvider(MockAIProvider(), factory, lambda a, m: Rec(m))
    await provider.extract_assignment("CSC 301 stack project", media_base64="AAAA", mime_type="image/jpeg")
    assert used == ["sees"]


@pytest.mark.asyncio
async def test_admin_api_add_list_reorder_and_hides_key(test_session, monkeypatch):
    async def lister(_):
        return ["gpt-4o-mini", "gemini-2.5-flash"]

    async def prober(_, __):
        return 80

    real_sync = ai_registry.sync_account

    async def sync(session, account, **kw):
        return await real_sync(session, account, lister=lister, prober=prober)

    monkeypatch.setattr(ai_registry, "sync_account", sync)

    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post("/api/v1/admin/ai/providers", json={"kind": "openai", "api_key": "sk-test-abcdef123456"}, headers=H)
        assert res.status_code == 201, res.text
        body = res.json()
        assert "sk-test" not in res.text and body["key_hint"] == "…3456"
        assert {m["model_id"] for m in body["models"]} == {"gpt-4o-mini", "gemini-2.5-flash"}

        routing = (await client.get("/api/v1/admin/ai/routing", headers=H)).json()
        assert routing["chain"][0]["model_id"] in {"gpt-4o-mini", "gemini-2.5-flash"}
        ids = [m["id"] for m in reversed(routing["chain"])]
        res = await client.put("/api/v1/admin/ai/models/order", json={"model_ids": ids}, headers=H)
        assert res.status_code == 200 and [m["id"] for m in res.json()["chain"]] == ids

        res = await client.post("/api/v1/admin/ai/providers", json={"kind": "custom", "api_key": "sk-test-abcdef123456"}, headers=H)
        assert res.status_code == 422
        res = await client.post("/api/v1/admin/ai/providers", json={"kind": "openai_compatible", "api_key": "sk-test-abcdef123456"}, headers=H)
        assert res.status_code == 422  # base URL required

        assert (await client.delete(f"/api/v1/admin/ai/providers/{body['id']}", headers=H)).status_code == 200
        assert (await client.get("/api/v1/admin/ai/providers", headers=H)).json() == []
    app.dependency_overrides.clear()


FREE_KINDS = ["nvidia", "cohere", "zhipu", "tokenharbor", "axforge", "vaaya", "runcrate", "cloudflare"]


def test_free_provider_kinds_registered_with_https_urls():
    for kind in FREE_KINDS:
        spec = catalog.PROVIDER_KINDS[kind]
        if spec.needs_base_url:
            assert spec.base_url is None
        else:
            assert spec.base_url.startswith("https://") and not spec.base_url.endswith("/")


def test_every_catalog_kind_builds_a_provider():
    from backend.app.integrations.ai.factory import build_ai_provider

    for kind, spec in catalog.PROVIDER_KINDS.items():
        base = spec.base_url or "https://example.com/v1"
        provider = build_ai_provider(kind, api_key="k-12345678", model="m", base_url=base, strict=True)
        assert provider is not None, kind


async def test_free_provider_lists_models_with_bearer_key():
    import httpx

    seen = {}

    def handler(request: httpx.Request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200, json={"data": [{"id": "deepseek-v4-flash"}, {"id": "bge-m3-embed"}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        ids = await catalog.list_models("tokenharbor", "key-12345678", None, client=client)
    assert seen["url"] == "https://tokenharbor.ai/v1/models" and seen["auth"] == "Bearer key-12345678"
    assert ids == ["deepseek-v4-flash"]


def test_cloudflare_requires_account_url():
    import pytest

    with pytest.raises(ValueError):
        catalog.effective_base_url("cloudflare", None)
    url = "https://api.cloudflare.com/client/v4/accounts/abc/ai/v1"
    assert catalog.effective_base_url("cloudflare", url) == url


async def test_tunables_api_roundtrip(test_session):
    from httpx import ASGITransport, AsyncClient

    from backend.app.core.database import get_db
    from backend.app.main import app

    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            rows = (await client.get("/api/v1/admin/tunables", headers=H)).json()
            assert {r["key"] for r in rows} == {"AI_CALL_BUDGET_SECONDS", "AI_ALERT_COOLDOWN_HOURS", "FOLLOWUP_MERGE_SECONDS", "PENDING_EXPIRY_HOURS",
                                                  "DRAFT_BASE_PRICE", "DRAFT_QUESTION_PRICE", "DRAFT_LENGTH_PRICE", "DRAFT_RUSH_HOURS", "DRAFT_RUSH_PERCENT",
                                                  "PRINT_BASE_PRICE", "PRINT_COPY_PRICE", "PRINT_PAGE_PRICE"}
            assert not any(r["customised"] for r in rows)

            res = await client.put("/api/v1/admin/tunables/AI_CALL_BUDGET_SECONDS", json={"value": 20}, headers=H)
            assert res.status_code == 200 and res.json()["value"] == 20 and res.json()["customised"]

            res = await client.put("/api/v1/admin/tunables/AI_CALL_BUDGET_SECONDS", json={"value": 1}, headers=H)
            assert res.status_code == 422
            assert (await client.put("/api/v1/admin/tunables/NOPE", json={"value": 1}, headers=H)).status_code == 404

            res = await client.put("/api/v1/admin/tunables/AI_CALL_BUDGET_SECONDS", json={"value": None}, headers=H)
            assert res.json()["customised"] is False
    finally:
        app.dependency_overrides.clear()
