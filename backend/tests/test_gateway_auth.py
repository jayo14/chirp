import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.gateway_auth import GatewayAuthFile

URL = "/api/v1/gateway/auth-state"


@pytest.fixture
async def client(test_session):
    async def override_db():
        yield test_session

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_auth_state_round_trip_is_encrypted_and_secret_protected(client, test_session):
    headers = {"X-Gateway-Secret": settings.WHATSAPP_GATEWAY_SECRET}
    assert (await client.get(URL)).status_code in (401, 403)
    assert (await client.put(URL, json={"files": {"creds.json": "{}"}}, headers={"X-Gateway-Secret": "wrong"})).status_code in (401, 403)

    secret_text = '{"noiseKey":"super-secret-private-key"}'
    assert (await client.put(URL, json={"files": {"creds.json": secret_text, "pre-key-1.json": "{}"}}, headers=headers)).json() == {"saved": 2}
    stored = (await test_session.execute(select(GatewayAuthFile).where(GatewayAuthFile.name == "creds.json"))).scalar_one()
    assert "super-secret-private-key" not in stored.value  # encrypted at rest

    await client.put(URL, json={"files": {"creds.json": "updated"}}, headers=headers)  # upsert
    files = (await client.get(URL, headers=headers)).json()["files"]
    assert files == {"creds.json": "updated", "pre-key-1.json": "{}"}

    assert (await client.post(f"{URL}/delete", json={"names": ["pre-key-1.json"]}, headers=headers)).json() == {"deleted": 1}
    assert list((await client.get(URL, headers=headers)).json()["files"]) == ["creds.json"]


@pytest.mark.asyncio
async def test_rejects_unsafe_file_names(client):
    headers = {"X-Gateway-Secret": settings.WHATSAPP_GATEWAY_SECRET}
    assert (await client.put(URL, json={"files": {"../etc/passwd": "x"}}, headers=headers)).status_code == 422
    assert (await client.post(f"{URL}/delete", json={"names": ["a/b"]}, headers=headers)).status_code == 422


@pytest.mark.asyncio
async def test_delete_all_forgets_the_login(client):
    headers = {"X-Gateway-Secret": settings.WHATSAPP_GATEWAY_SECRET}
    await client.put(URL, json={"files": {"creds.json": "{}"}}, headers=headers)
    assert (await client.delete(URL, headers=headers)).status_code == 200
    assert (await client.get(URL, headers=headers)).json() == {"files": {}}
    assert (await client.delete(URL)).status_code in (401, 403)
