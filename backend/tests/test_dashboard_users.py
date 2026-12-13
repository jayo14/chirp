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


@pytest.mark.asyncio
async def test_verify_endpoint_requires_key_and_never_returns_hash(test_session):
    await users.create_user(test_session, "boss@example.edu", PW)
    await test_session.commit()

    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            body = {"email": "boss@example.edu", "password": PW}
            assert (await c.post("/api/v1/admin/dashboard-users/verify", json=body)).status_code in (401, 403)
            ok = (await c.post("/api/v1/admin/dashboard-users/verify", json=body, headers=H)).json()
            assert ok["ok"] and ok["user"]["role"] == "super_admin" and "password" not in str(ok).lower()
            bad = (await c.post("/api/v1/admin/dashboard-users/verify", json={**body, "password": "nope nope nope"}, headers=H)).json()
            assert bad == {"ok": False}
    finally:
        app.dependency_overrides.clear()
