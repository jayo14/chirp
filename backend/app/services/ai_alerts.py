"""Tells admins on WhatsApp when the AI needs a human (quota gone, key rejected, model retired).

These problems do not fix themselves, and meanwhile Chirp quietly falls back to reading messages without AI, so
without an alert the first sign would be a confused class. Each distinct problem is reported at most once per
AI_ALERT_COOLDOWN_HOURS.
"""
import logging
import time
from typing import Dict, Iterable, Optional, Tuple

from backend.app.core.config import settings
from backend.app.services import ai_errors

logger = logging.getLogger(__name__)

_ICON = {
    ai_errors.QUOTA_EXHAUSTED: "💳", ai_errors.AUTH_FAILED: "🔑", ai_errors.MODEL_UNAVAILABLE: "🧩",
    ai_errors.NOT_CONFIGURED: "⚙️", ai_errors.RATE_LIMITED: "⏳",
}
_LABEL = {
    ai_errors.QUOTA_EXHAUSTED: "quota or balance used up", ai_errors.AUTH_FAILED: "API key rejected",
    ai_errors.MODEL_UNAVAILABLE: "model retired or not found", ai_errors.NOT_CONFIGURED: "no API key set",
    ai_errors.RATE_LIMITED: "rate limited", ai_errors.TIMEOUT: "timed out", ai_errors.SERVER_ERROR: "provider is down",
    ai_errors.NETWORK: "unreachable",
}
_FIX = {
    ai_errors.QUOTA_EXHAUSTED: "Top up that account, or add another provider.",
    ai_errors.AUTH_FAILED: "Replace the API key.",
    ai_errors.MODEL_UNAVAILABLE: "Choose a current model in AI settings.",
    ai_errors.NOT_CONFIGURED: "Add the API key in AI settings.",
}

_last_sent: Dict[str, float] = {}


def reset() -> None:
    _last_sent.clear()


def _due(key: str, cooldown_hours: float) -> bool:
    now = time.monotonic()
    last = _last_sent.get(key)
    if last is not None and now - last < cooldown_hours * 3600:
        return False
    _last_sent[key] = now
    return True


def build_alert(problems: Iterable[Tuple[str, str, ai_errors.ErrorInfo]]) -> str:
    seen, lines, fixes = set(), [], []
    for provider, model, info in problems:
        key = (provider, model, info.category)
        if key in seen:
            continue
        seen.add(key)
        status = f", HTTP {info.http_status}" if info.http_status else ""
        lines.append(f"{_ICON.get(info.category, '⚠️')} *{provider}* · {model}: {_LABEL.get(info.category, info.category)}{status}")
        if info.category in _FIX and _FIX[info.category] not in fixes:
            fixes.append(_FIX[info.category])
    return "\n".join(
        ["⚠️ *Chirp AI problem*", ""] + lines + [""] + fixes
        + ["Until then Chirp reads messages itself: it still catches most text assignments, but not photos or messy messages.",
           "Details: Dashboard → AI usage."]
    )


async def alert_admins(gateway, admin_repo, problems, cooldown_hours: Optional[float] = None) -> int:
    """Send the alert for problems that are due; returns how many admins were told."""
    hours = settings.AI_ALERT_COOLDOWN_HOURS if cooldown_hours is None else cooldown_hours
    fresh = [p for p in problems if _due(f"{p[0]}|{p[1]}|{p[2].category}", hours)]
    if not fresh:
        return 0
    text = build_alert(fresh)
    sent = 0
    for jid in await admin_repo.get_all_active_admin_jids(settings.admin_jid_list):
        try:
            await gateway.send_text(to=jid, text=text)
            sent += 1
        except Exception as exc:
            logger.warning("Could not send the AI alert to %s (%s)", jid, type(exc).__name__)
    logger.error("AI problem alert sent to %s admin(s): %s", sent, text.replace("\n", " | "))
    return sent
