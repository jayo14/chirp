from datetime import datetime, timedelta, timezone

import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.services import auth_guard_service as guard

H = {"X-Admin-API-Key": settings.ADMIN_API_KEY}


@pytest.mark.asyncio
async def test_lockout_backoff_and_reset(test_session):
    keys = ["ip:1.2.3.4", "email:a@b.c"]
    t0 = datetime.now(timezone.utc)
    for _ in range(4):
        await guard.record_failure(test_session, keys, t0)
    assert await guard.lockout_seconds(test_session, keys, t0) == 0
    await guard.record_failure(test_session, keys, t0)
    assert 30 <= await guard.lockout_seconds(test_session, keys, t0) <= 31
    await guard.record_failure(test_session, keys, t0 + timedelta(seconds=40))
    assert await guard.lockout_seconds(test_session, keys, t0 + timedelta(seconds=40)) > 55
    await guard.record_success(test_session, keys)
    assert await guard.lockout_seconds(test_session, keys, t0) == 0


@pytest.mark.asyncio
async def test_lockout_is_shared_across_emails_from_one_ip(test_session):
    for i in range(5):
        await guard.record_failure(test_session, ["ip:9.9.9.9", f"email:u{i}@x.y"])
    assert await guard.lockout_seconds(test_session, ["ip:9.9.9.9", "email:new@x.y"]) > 0


@pytest.mark.asyncio
async def test_keys_are_not_stored_in_clear(test_session):
    from sqlalchemy import select
    from backend.app.models.auth_guard import LoginGuardEntry

    await guard.record_failure(test_session, ["ip:10.0.0.1"])
    keys = (await test_session.execute(select(LoginGuardEntry.key))).scalars().all()
    assert keys and all("10.0.0.1" not in k for k in keys)
