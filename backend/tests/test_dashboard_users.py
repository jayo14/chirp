import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.passwords import hash_password, verify_password
from backend.app.main import app
from backend.app.services import dashboard_user_service as users

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}
PW = "correct horse battery staple"


def test_password_hashing_roundtrip_and_rules():
    stored = hash_password(PW)
    assert stored.startswith("scrypt$") and PW not in stored
    assert verify_password(PW, stored) and not verify_password(PW + "x", stored)
    assert not verify_password(PW, "garbage")
    assert hash_password(PW) != stored  # unique salt
    with pytest.raises(ValueError):
        hash_password("short")


@pytest.mark.asyncio
async def test_authenticate_rules(test_session):
    user = await users.create_user(test_session, " Boss@Example.EDU ", PW, "Boss")
    assert user.email == "boss@example.edu"
    with pytest.raises(ValueError):
        await users.create_user(test_session, "boss@example.edu", PW)
    assert await users.authenticate(test_session, "BOSS@example.edu", PW) is not None
    assert user.last_login_at is not None
    assert await users.authenticate(test_session, "boss@example.edu", "wrong password!!") is None
    assert await users.authenticate(test_session, "nobody@example.edu", PW) is None
    user.is_active = False
    assert await users.authenticate(test_session, "boss@example.edu", PW) is None


@pytest.fixture
async def client(test_session):
    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def _login(client, password=PW, ip="9.9.9.9"):
    return await client.post("/api/v1/auth/login", json={"email": "boss@example.edu", "password": password, "client_ip": ip})


@pytest.mark.asyncio
async def test_login_session_and_logout(client, test_session):
    await users.create_user(test_session, "boss@example.edu", PW)
    await test_session.commit()

    assert (await _login(client, "wrong password!!")).status_code == 401
    res = await _login(client)
    body = res.json()
    assert res.status_code == 200 and body["user"]["role"] == "super_admin" and "hash" not in str(body).lower()
    token = body["token"]
    auth = {"Authorization": f"Bearer {token}"}

    assert (await client.get("/api/v1/auth/session")).status_code == 401
    assert (await client.get("/api/v1/auth/session", headers=auth)).json()["user"]["email"] == "boss@example.edu"
    # the raw token is never stored
    from sqlalchemy import select
    from backend.app.models.dashboard_user import DashboardSession
    stored = (await test_session.execute(select(DashboardSession.token_hash))).scalars().all()
    assert token not in stored and len(stored) == 1

    assert (await client.post("/api/v1/auth/logout", headers=auth)).status_code == 200
    assert (await client.get("/api/v1/auth/session", headers=auth)).status_code == 401


@pytest.mark.asyncio
async def test_session_token_opens_admin_api_and_sets_audit_actor(client, test_session):
    await users.create_user(test_session, "boss@example.edu", PW)
    await test_session.commit()
    token = (await _login(client)).json()["token"]
    auth = {"Authorization": f"Bearer {token}", "X-Admin-Actor": "someone-else"}  # spoofed header is ignored

    assert (await client.get("/api/v1/admin/agent/actions")).status_code == 403
    assert (await client.get("/api/v1/admin/agent/actions", headers={"Authorization": "Bearer nope"})).status_code == 403
    assert (await client.get("/api/v1/admin/agent/actions", headers=auth)).status_code == 200

    made = await client.post("/api/v1/admin/partners", json={"name": "Print Hub"}, headers=auth)
    assert made.status_code in (200, 201)
    from sqlalchemy import select
    from backend.app.models.audit import AdminAuditEvent
    actors = (await test_session.execute(select(AdminAuditEvent.actor))).scalars().all()
    assert "boss@example.edu" in actors and "someone-else" not in actors


@pytest.mark.asyncio
async def test_disabled_user_loses_session_and_login_locks_out(client, test_session):
    user = await users.create_user(test_session, "boss@example.edu", PW)
    await test_session.commit()
    token = (await _login(client)).json()["token"]
    user.is_active = False
    await test_session.commit()
    assert (await client.get("/api/v1/auth/session", headers={"Authorization": f"Bearer {token}"})).status_code == 401
    assert (await _login(client)).status_code == 401

    user.is_active = True
    await test_session.commit()
    for _ in range(4):  # one failure was already recorded above
        assert (await _login(client, "wrong password!!", ip="1.1.1.1")).status_code == 401
    locked = await _login(client, PW, ip="1.1.1.1")
    assert locked.status_code == 429 and int(locked.headers["Retry-After"]) > 0


@pytest.mark.asyncio
async def test_whatsapp_reconnect_and_unlink_are_audited(client, test_session, monkeypatch):
    from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
    from backend.app.models.audit import AdminAuditEvent
    from sqlalchemy import select

    calls = []

    async def restart(self):
        calls.append("restart")
        return True

    async def unlink(self):
        calls.append("unlink")
        return calls.count("unlink") < 2  # second attempt: gateway unreachable

    monkeypatch.setattr(WhatsAppGatewayClient, "restart_session", restart)
    monkeypatch.setattr(WhatsAppGatewayClient, "unlink_session", unlink)
    await users.create_user(test_session, "boss@example.edu", PW)
    await test_session.commit()
    auth = {"Authorization": f"Bearer {(await _login(client)).json()['token']}"}

    assert (await client.post("/api/v1/admin/whatsapp/reconnect")).status_code == 403
    assert (await client.post("/api/v1/admin/whatsapp/reconnect", headers=auth)).status_code == 200
    assert (await client.post("/api/v1/admin/whatsapp/unlink", headers=auth)).status_code == 200
    assert (await client.post("/api/v1/admin/whatsapp/unlink", headers=auth)).status_code == 502
    actions = (await test_session.execute(select(AdminAuditEvent.action))).scalars().all()
    assert "whatsapp.reconnect" in actions and actions.count("whatsapp.unlink") == 1


@pytest.mark.asyncio
async def test_a_session_in_use_is_extended_and_an_idle_one_is_not(test_session):
    from datetime import timedelta
    from sqlalchemy import select
    from backend.app.models.base import utc_now
    from backend.app.models.dashboard_user import DashboardSession

    user = await users.create_user(test_session, "busy@example.edu", PW, "Busy")
    token, _ = await users.create_session(test_session, user)
    await test_session.commit()
    row = (await test_session.execute(select(DashboardSession))).scalars().first()

    row.expires_at = utc_now() + timedelta(hours=1)  # under half the idle window left
    await test_session.commit()
    assert await users.resolve_session(test_session, token) is not None
    await test_session.refresh(row)
    assert row.expires_at.replace(tzinfo=utc_now().tzinfo) - utc_now() > timedelta(hours=7), "use renews the session"

    row.created_at = utc_now() - timedelta(days=31)  # past the absolute limit: renewal is capped, not endless
    row.expires_at = utc_now() + timedelta(minutes=30)
    await test_session.commit()
    assert await users.resolve_session(test_session, token) is not None
    await test_session.refresh(row)
    assert row.expires_at.replace(tzinfo=utc_now().tzinfo) - utc_now() <= timedelta(minutes=30)

    row.expires_at = utc_now() - timedelta(seconds=1)  # an expired session stays expired
    await test_session.commit()
    assert await users.resolve_session(test_session, token) is None
