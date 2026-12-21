"""Regression tests for security holes: each one failed before its fix."""
import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.admin import Administrator

KEY = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


@pytest.fixture
def client(test_session):
    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    yield AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_audit_export_with_details_downloads(client, test_session):
    async with client:
        await client.put("/api/v1/admin/maintenance/all", json={"paused": False}, headers=KEY)
        res = await client.get("/api/v1/admin/audit-logs/export", headers=KEY)
    assert res.status_code == 200 and "maintenance.resumed" in res.text
