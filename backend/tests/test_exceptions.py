import pytest
from httpx import AsyncClient, ASGITransport
from backend.app.main import app
from backend.app.core.exceptions import AssignmentNotFoundException


@pytest.mark.asyncio
async def test_custom_exception_handler():
    @app.get("/test-not-found")
    async def trigger_not_found():
        raise AssignmentNotFoundException("TEST1234")

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/test-not-found")
        assert response.status_code == 404
        data = response.json()
        assert data["success"] is False
        assert data["error_type"] == "AssignmentNotFoundException"
        assert "TEST1234" in data["message"]


def test_production_validation_rejects_weak_settings(monkeypatch):
    from backend.app.core.config import Settings

    weak = Settings(APP_ENV="production", DEBUG=True, CORS_ORIGINS="*", ADMIN_API_KEY="short",
                    BACKEND_SECRET_KEY="short", WHATSAPP_GATEWAY_SECRET="short", CLASS_GROUP_JID="1203@g.us")
    import pytest as _pytest
    with _pytest.raises(RuntimeError) as exc:
        weak.validate_production_settings()
    message = str(exc.value)
    assert "CORS_ORIGINS" in message and "DEBUG" in message and "ADMIN_API_KEY" in message

    strong = Settings(APP_ENV="production", DEBUG=False, CORS_ORIGINS="https://admin.example.edu",
                      ADMIN_API_KEY="a" * 40, BACKEND_SECRET_KEY="b" * 40, WHATSAPP_GATEWAY_SECRET="c" * 40,
                      CLASS_GROUP_JID="1203@g.us", AI_PROVIDER="openai", AI_API_KEY="sk-real-key-value",
                      DATABASE_URL="postgresql://u:p@db.x.supabase.co:5432/postgres", STORAGE_PROVIDER="s3",
                      S3_ENDPOINT_URL="https://x.supabase.co/storage/v1/s3", S3_BUCKET="b", S3_ACCESS_KEY_ID="k", S3_SECRET_ACCESS_KEY="s")
    strong.validate_production_settings()

    mocked = strong.model_copy(update={"AI_PROVIDER": "mock"})
    with _pytest.raises(RuntimeError, match="AI_PROVIDER=mock"):
        mocked.validate_production_settings()
