import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.admin import Administrator


def _headers(actor=None):
    h = {"X-Admin-API-Key": settings.ADMIN_API_KEY}
    if actor:
        h["X-Admin-Actor"] = actor
    return h


async def _client(test_session):
    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_moderator_cannot_change_settings_or_add_admins(test_session):
    test_session.add(Administrator(phone_or_jid="mod@s.whatsapp.net", name="Mod", role="moderator"))
    await test_session.commit()
    async with await _client(test_session) as client:
        res = await client.post("/api/v1/admin/settings", json={"key": "x", "value": "1"}, headers=_headers("Mod"))
        assert res.status_code == 403
        res = await client.post(
            "/api/v1/admin/add", json={"phone_or_jid": "2348011111111", "role": "admin"}, headers=_headers("Mod")
        )
        assert res.status_code == 403
        res = await client.get("/api/v1/admin/settings", headers=_headers("Mod"))
        assert res.status_code == 200
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_admin_role_cannot_manage_admins_but_super_admin_can(test_session):
    test_session.add(Administrator(phone_or_jid="adm@s.whatsapp.net", name="Adm", role="admin"))
    test_session.add(Administrator(phone_or_jid="sup@s.whatsapp.net", name="Sup", role="super_admin"))
    await test_session.commit()
    body = {"phone_or_jid": "2348022222222", "role": "moderator"}
    async with await _client(test_session) as client:
        assert (await client.post("/api/v1/admin/add", json=body, headers=_headers("Adm"))).status_code == 403
        assert (await client.post("/api/v1/admin/add", json=body, headers=_headers("Sup"))).status_code == 200
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_disabled_admin_is_blocked(test_session):
    test_session.add(Administrator(phone_or_jid="off@s.whatsapp.net", name="Off", role="super_admin", is_active=False))
    await test_session.commit()
    async with await _client(test_session) as client:
        res = await client.post("/api/v1/admin/settings", json={"key": "x", "value": "1"}, headers=_headers("Off"))
        assert res.status_code == 403
    app.dependency_overrides.clear()
