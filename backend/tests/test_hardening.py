"""Regression tests for security holes: each one failed before its fix."""
from datetime import datetime, timezone

import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.admin import Administrator
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.services.calendar_service import CalendarService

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
