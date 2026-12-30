"""Maintenance switches: stop Chirp sending to one group, or to everyone.

A switch is a row in ``bot_settings``; no row means Chirp works normally.
"""
import logging
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core import database
from backend.app.models.settings import BotSetting
from backend.app.repositories.settings_repo import SettingsRepository

logger = logging.getLogger(__name__)

ALL_KEY = "maintenance.all"
GROUP_PREFIX = "maintenance.group."
NOTICE = "🛠️ Chirp is currently undergoing maintenance and will be back soon."


async def state(session: AsyncSession) -> dict:
    """``{"all": bool, "groups": [jid, ...]}``."""
    keys = (await session.execute(
        select(BotSetting.key).where(BotSetting.key.startswith("maintenance."))
    )).scalars().all()
    return {
        "all": ALL_KEY in keys,
        "groups": sorted(k[len(GROUP_PREFIX):] for k in keys if k.startswith(GROUP_PREFIX)),
    }


async def is_paused(session: AsyncSession, jid: Optional[str] = None) -> bool:
    """True when everything is paused, or this chat is."""
    keys = [ALL_KEY, GROUP_PREFIX + jid] if jid else [ALL_KEY]
    found = await session.execute(select(BotSetting.key).where(BotSetting.key.in_(keys)).limit(1))
    return found.first() is not None


async def set_paused(session: AsyncSession, paused: bool, group_jid: Optional[str] = None) -> None:
    """Flip the global switch, or one group's when ``group_jid`` is given. The caller commits."""
    repo = SettingsRepository(session)
    key = GROUP_PREFIX + group_jid if group_jid else ALL_KEY
    if paused:
        await repo.set(key, "on", description="Maintenance switch")
    else:
        await repo.delete(key)


async def blocks_sending(jid: str) -> bool:
    """``is_paused`` for callers without a database session, such as the gateway client."""
    try:
        async with database.async_session_maker() as session:
            return await is_paused(session, jid)
    except Exception as exc:
        logger.warning(f"Could not read the maintenance switches, sending anyway: {type(exc).__name__}")
        return False
