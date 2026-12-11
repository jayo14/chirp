import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core import db_url
from backend.app.core.config import Settings, settings
from backend.app.core.database import get_db
from backend.app.integrations.storage.local import LocalStorageProvider
from backend.app.integrations.storage.s3 import S3StorageProvider
from backend.app.main import app
from backend.app.models.attachment import Attachment

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


def test_urls_from_supabase_are_normalized():
    assert db_url.normalize_database_url("postgresql://u:p@h:5432/postgres") == "postgresql+asyncpg://u:p@h:5432/postgres"
    assert db_url.normalize_database_url("postgres://u:p@h:6543/postgres") == "postgresql+asyncpg://u:p@h:6543/postgres"
    assert db_url.normalize_database_url("sqlite:///./x.db") == "sqlite+aiosqlite:///./x.db"
    assert Settings(DATABASE_URL="postgresql://u:p@h/db").DATABASE_URL.startswith("postgresql+asyncpg://")
    assert Settings(DATABASE_MIGRATION_URL="").DATABASE_MIGRATION_URL is None


def test_engine_options_for_each_target():
    assert db_url.engine_kwargs("sqlite+aiosqlite:///x.db")["connect_args"] == {"check_same_thread": False}
    local = db_url.engine_kwargs("postgresql+asyncpg://u:p@localhost:5432/db")
    assert "ssl" not in local["connect_args"]
    direct = db_url.engine_kwargs("postgresql+asyncpg://u:p@db.abc.supabase.co:5432/postgres")
    assert direct["connect_args"]["ssl"] == "require" and "statement_cache_size" not in direct["connect_args"]
    pooled_url = "postgresql+asyncpg://u:p@aws-0-eu.pooler.supabase.com:6543/postgres"
    pooled = db_url.engine_kwargs(pooled_url)
    assert pooled["connect_args"]["statement_cache_size"] == 0 and pooled["connect_args"]["prepared_statement_name_func"]() != pooled["connect_args"]["prepared_statement_name_func"]()
    assert db_url.engine_url(pooled_url).endswith("?prepared_statement_cache_size=0")
    assert db_url.engine_url("postgresql+asyncpg://u:p@h:5432/db") == "postgresql+asyncpg://u:p@h:5432/db"
    assert "ssl" not in db_url.engine_kwargs("postgresql+asyncpg://u:p@h.supabase.co:5432/db", ssl=False)["connect_args"]


def test_production_requires_postgres_and_durable_storage():
    weak = Settings(APP_ENV="production", DEBUG=False, CORS_ORIGINS="https://a.example.edu", ADMIN_API_KEY="a" * 40, BACKEND_SECRET_KEY="b" * 40,
                    WHATSAPP_GATEWAY_SECRET="c" * 40, CLASS_GROUP_JID="1203@g.us", AI_PROVIDER="mock",
                    DATABASE_URL="sqlite+aiosqlite:///x.db", STORAGE_PROVIDER="local")
    with pytest.raises(RuntimeError) as exc:
        weak.validate_production_settings()
    assert "Postgres" in str(exc.value) and "STORAGE_PROVIDER" in str(exc.value)


class FakeS3Client:
    def __init__(self):
        self.puts = []

    def put_object(self, **kw):
        self.puts.append(kw)


@pytest.mark.asyncio
async def test_s3_uploads_are_private_without_acl(monkeypatch):
    storage = S3StorageProvider(endpoint_url="https://ref.supabase.co/storage/v1/s3", bucket="chirp", access_key_id="k", secret_access_key="s")
    storage.client = FakeS3Client()
    monkeypatch.setattr(settings, "S3_PUBLIC_READ", False)
    url, key = await storage.save_file(b"x", "a b.pdf", "application/pdf")
    assert "ACL" not in storage.client.puts[0] and url == f"s3://chirp/{key}" and key.endswith("_a_b.pdf")
    monkeypatch.setattr(settings, "S3_PUBLIC_READ", True)
    url, _ = await storage.save_file(b"x", "a.pdf", "application/pdf")
    assert storage.client.puts[1]["ACL"] == "public-read" and url.startswith("https://ref.supabase.co/")


@pytest.mark.asyncio
async def test_attachment_download_streams_through_api(test_session, tmp_path, monkeypatch):
    storage = LocalStorageProvider(base_dir=str(tmp_path))
    url, path = await storage.save_file(b"%PDF-original", "../sheet.pdf", "application/pdf")
    att = Attachment(file_name='sheet"\r\n.pdf', file_url=url, storage_path=path, mime_type="application/pdf")
    test_session.add(att)
    await test_session.commit()
    monkeypatch.setattr("backend.app.integrations.storage.factory.get_storage_provider", lambda: storage)

    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get(f"/api/v1/assignments/attachments/{att.id}/download")).status_code == 403
        res = await client.get(f"/api/v1/assignments/attachments/{att.id}/download", headers=H)
        assert res.status_code == 200 and res.content == b"%PDF-original"
        assert "\r" not in res.headers["content-disposition"] and res.headers["x-content-type-options"] == "nosniff"
        assert (await client.get("/api/v1/assignments/attachments/missing/download", headers=H)).status_code == 404
    app.dependency_overrides.clear()
