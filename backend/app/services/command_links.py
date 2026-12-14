"""Tap-to-run links: a wa.me link that opens the chat with Chirp with a command already typed.

WhatsApp does not allow personal-number bots to send real buttons, so a link is the closest thing: one tap opens
the chat with the command filled in, a second tap sends it.
"""
import re
from typing import Optional
from urllib.parse import quote

from backend.app.core.config import settings
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient

_cached: Optional[str] = None


async def bot_number() -> Optional[str]:
    global _cached
    if _cached:
        return _cached
    if settings.BOT_PUBLIC_NUMBER:
        _cached = re.sub(r"\D", "", settings.BOT_PUBLIC_NUMBER) or None
        return _cached
    try:
        status = await WhatsAppGatewayClient().get_status()
    except Exception:
        return None
    phone = str(status.get("connectedPhone") or "").split(":")[0].split("@")[0]
    _cached = phone if phone.isdigit() else None
    return _cached


def link(number: Optional[str], command: str) -> str:
    """The tappable form of a command, or the plain command when the bot number is unknown."""
    return f"https://wa.me/{number}?text={quote(command, safe='')}" if number else f"`{command}`"
