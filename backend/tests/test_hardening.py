"""Regression tests for security holes: each one failed before its fix."""
import asyncio
import io
from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.app.api.routes.dashboard_auth import LoginRequest, login
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.integrations.storage.base import safe_filename
from backend.app.main import app
from backend.app.models.admin import Administrator
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.services.calendar_service import CalendarService
from backend.app.services.media_processing.media_service import MAX_RENDER_PIXELS, render_scale
from backend.app.services.media_processing.ocr_service import prepare_image
from backend.app.services.orchestrator import WhatsAppOrchestrator
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services import auth_guard_service as guard
from backend.app.services import class_signup_service as signups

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


def test_calendar_text_cannot_add_lines_to_the_feed():
    a = Assignment(id="1", course_code="SEN301", title="Set\r\nBEGIN:VEVENT", description="a;b\rATTENDEE:x",
                   deadline_at=datetime(2027, 1, 1, tzinfo=timezone.utc), status=AssignmentStatus.PUBLISHED)
    lines = CalendarService.generate_ics([a]).split("\r\n")
    assert lines.count("BEGIN:VEVENT") == 1
    assert not any("\r" in line or "\n" in line for line in lines)
    assert not any(line.startswith("ATTENDEE") for line in lines)


@pytest.mark.parametrize("name", ["x/../../other/evil.sh", "..\\..\\evil", "a?x=1#b.pdf", "é" * 400 + ".pdf", "..", ""])
def test_sender_file_names_stay_one_short_segment(name):
    cleaned = safe_filename(name)
    assert cleaned and "/" not in cleaned and "\\" not in cleaned and not cleaned.startswith(".")
    assert "?" not in cleaned and "#" not in cleaned and len(cleaned.encode()) <= 140


@pytest.mark.asyncio
async def test_moderator_cannot_read_the_pairing_code_or_link_a_group(client, test_session):
    test_session.add(Administrator(phone_or_jid="mod@s.whatsapp.net", name="Mod", role="moderator"))
    await test_session.commit()
    mod = {**KEY, "X-Admin-Actor": "Mod"}
    async with client:
        assert (await client.get("/api/v1/admin/whatsapp-pairing", headers=mod)).status_code == 403
        res = await client.post("/api/v1/admin/class-signups/x/link", json={"group_jid": "1-2@g.us"}, headers=mod)
    assert res.status_code == 403


@pytest.mark.asyncio
async def test_api_description_is_not_published(client):
    async with client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert (await client.get(path)).status_code == 404


@pytest.mark.asyncio
async def test_oversized_bodies_are_refused_with_or_without_a_declared_length(client):
    async def chunked():
        for _ in range(3):
            yield b"x" * 1024 * 1024

    async with client:
        assert (await client.post("/api/v1/auth/login", content=b"x" * (3 * 1024 * 1024))).status_code == 413
        assert (await client.post("/api/v1/auth/login", content=chunked())).status_code == 413


@pytest.mark.asyncio
async def test_non_ascii_credentials_are_refused_not_crashed_on(client):
    bad = "clé".encode("latin-1")
    async with client:
        assert (await client.get("/api/v1/admin/pending", headers={"X-Admin-API-Key": bad})).status_code == 403
        res = await client.post("/api/v1/webhook/whatsapp", json={}, headers={"X-Gateway-Secret": bad})
    assert res.status_code == 401


async def _signup(db, n, name="Ada"):
    return (await signups.create_signup(db, rep_name=name, whatsapp_number=f"23480{n:08d}", email=None, school="LASU",
                                        class_name="CS 300", class_size=None, client_ip=f"10.0.{n}.1"))[0]


@pytest.mark.asyncio
async def test_signups_are_capped_even_when_each_claims_a_new_address(test_session):
    for n in range(signups.MAX_SIGNUPS_PER_HOUR):
        await _signup(test_session, n)
    with pytest.raises(signups.SignupError):
        await _signup(test_session, 999)


@pytest.mark.asyncio
async def test_signup_text_cannot_fake_lines_in_the_admin_message(test_session):
    row = await _signup(test_session, 1, name="Ada\n\n✅ Approved\u202e")
    assert row.rep_name == "Ada ✅ Approved"


@pytest.mark.asyncio
async def test_parallel_guesses_cannot_outrun_the_lockout(test_engine):
    factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def guess():
        async with factory() as db:
            try:
                await login(LoginRequest(email="a@b.co", password="wrong-password"), db)
            except HTTPException as exc:
                return exc.status_code

    codes = await asyncio.gather(*(guess() for _ in range(12)))
    assert codes.count(401) == guard.MAX_FREE_ATTEMPTS and codes.count(429) == 12 - guard.MAX_FREE_ATTEMPTS


@pytest.mark.asyncio
async def test_a_flood_from_one_number_is_ignored_but_admins_are_not_limited(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "BOT_PUBLIC_NUMBER", "2349000000000")  # no call to a real gateway for it
    mock_gateway_client.list_groups = AsyncMock(return_value=[])
    chirp = WhatsAppOrchestrator(gateway_client=mock_gateway_client)

    async def send(sender, n):
        return await chirp.handle_incoming_message(IncomingWhatsAppWebhook(
            messageId=f"{sender}-{n}", chatJid=sender, senderJid=sender, isGroup=False, timestamp=1, text="/help"), test_session)

    stranger, admin = "2348099999999@s.whatsapp.net", "2348000000000@s.whatsapp.net"
    results = [await send(stranger, n) for n in range(chirp._FLOOD_LIMIT + 2)]
    assert results[chirp._FLOOD_LIMIT - 1].get("reason") != "sender_rate_limited"
    assert results[-1]["reason"] == "sender_rate_limited"
    for n in range(chirp._FLOOD_LIMIT + 2):
        result = await send(admin, n)
    assert result.get("reason") != "sender_rate_limited"


def test_huge_pages_and_pictures_are_not_decoded_at_full_size():
    scale = render_scale(14400, 14400)  # the largest page a PDF can declare
    assert (14400 * scale) ** 2 <= MAX_RENDER_PIXELS * 1.01
    assert render_scale(595, 842) == 2.0
    buffer = io.BytesIO()
    Image.new("1", (8000, 6000)).save(buffer, format="PNG")
    with pytest.raises(ValueError):
        prepare_image(buffer.getvalue())
