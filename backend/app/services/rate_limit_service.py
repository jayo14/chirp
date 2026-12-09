import hashlib
import time
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.models.admin_resource import AdminResource
from backend.app.models.rate_limit_counter import RateLimitCounter


async def enforce_configured_limit(scope: str, request: Request, db: AsyncSession) -> None:
    configs = (await db.execute(select(AdminResource).where(
        AdminResource.kind == "rate_limits", AdminResource.status == "active"
    ).order_by(AdminResource.updated_at.desc()))).scalars().all()
    config = next((row for row in configs if (row.data or {}).get("scope") == scope), None)
    if not config:
        return
    data = config.data or {}
    limit = data.get("requests")
    window_seconds = data.get("window_seconds")
    if not isinstance(limit, int) or isinstance(limit, bool) or limit <= 0 or not isinstance(window_seconds, int) or isinstance(window_seconds, bool) or window_seconds <= 0:
        return

    now = int(time.time())
    bucket_start = datetime.fromtimestamp(now - now % window_seconds, timezone.utc)
    # The Next.js proxy hides the end-user address. Hash the observed peer so the
    # counter key does not persist a network address; for proxied clients this is
    # intentionally a shared scope-wide limit.
    peer = request.client.host if request.client else "unknown"
    scope_key = f"{scope}:{hashlib.sha256(peer.encode()).hexdigest()}"
    result = await db.execute(update(RateLimitCounter)
        .where(RateLimitCounter.scope_key == scope_key, RateLimitCounter.window_start == bucket_start)
        .values(count=RateLimitCounter.count + 1).returning(RateLimitCounter.count))
    count = result.scalar_one_or_none()
    if count is None:
        result = await db.execute(update(RateLimitCounter)
            .where(RateLimitCounter.scope_key == scope_key, RateLimitCounter.window_start != bucket_start)
            .values(window_start=bucket_start, count=1).returning(RateLimitCounter.count))
        count = result.scalar_one_or_none()
    if count is None:
        db.add(RateLimitCounter(scope_key=scope_key, window_start=bucket_start, count=1))
        try:
            await db.flush()
            count = 1
        except IntegrityError:
            await db.rollback()
            result = await db.execute(update(RateLimitCounter)
                .where(RateLimitCounter.scope_key == scope_key, RateLimitCounter.window_start == bucket_start)
                .values(count=RateLimitCounter.count + 1).returning(RateLimitCounter.count))
            count = result.scalar_one()
    await db.commit()
    if count > limit:
        retry_after = max(1, window_seconds - now % window_seconds)
        raise HTTPException(status_code=429, detail="Request limit reached. Wait briefly and try again.",
                            headers={"Retry-After": str(retry_after)})


def configured_rate_limit(scope: str):
    async def dependency(request: Request, db: AsyncSession = Depends(get_db)) -> None:
        await enforce_configured_limit(scope, request, db)
    return dependency
