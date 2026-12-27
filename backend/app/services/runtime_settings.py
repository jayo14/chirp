"""Tunable bot behaviour that admins can change from the dashboard without a redeploy.

Values live in the ``bot_settings`` table. When nothing is saved, the default from
``settings`` (the .env file) applies, so existing deployments behave as before.
"""
from dataclasses import dataclass
from typing import Optional, Union

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.repositories.settings_repo import SettingsRepository

Number = Union[int, float]
PREFIX = "tune."


@dataclass(frozen=True)
class Tunable:
    key: str            # also the attribute name on `settings`
    label: str
    description: str
    unit: str
    minimum: Number
    maximum: Number
    integer: bool = False

    @property
    def setting_key(self) -> str:
        return PREFIX + self.key

    @property
    def default(self) -> Number:
        return getattr(settings, self.key)

    def parse(self, raw) -> Number:
        try:
            value = float(raw)
        except (TypeError, ValueError):
            raise ValueError(f"{self.label} must be a number")
        if value != value or value in (float("inf"), float("-inf")):
            raise ValueError(f"{self.label} must be a finite number")
        if self.integer:
            value = int(round(value))
        if not (self.minimum <= value <= self.maximum):
            raise ValueError(f"{self.label} must be between {self.minimum:g} and {self.maximum:g} {self.unit}")
        return value


TUNABLES = {
    t.key: t
    for t in [
        Tunable("AI_CALL_BUDGET_SECONDS", "AI time budget",
                "The longest Chirp waits for the AI to read one message, across every provider it tries. After that it reads the message itself.",
                "seconds", 5, 300),
        Tunable("AI_ALERT_COOLDOWN_HOURS", "AI alert cooldown",
                "After telling admins about an AI problem (quota, bad key, retired model), wait this long before repeating the same alert.",
                "hours", 0, 168),
        Tunable("FOLLOWUP_MERGE_SECONDS", "Follow-up merge window",
                "A follow-up from the same person within this time (a deadline, a note) is added to their assignment instead of becoming a new one.",
                "seconds", 0, 3600, integer=True),
        Tunable("PENDING_EXPIRY_HOURS", "Card expiry",
                "A card nobody approved or rejected within this time is rejected automatically, so old junk never piles up. 0 keeps cards forever.",
                "hours", 0, 720),
        Tunable("DRAFT_BASE_PRICE", "Draft base price",
                "Charged to a student's wallet for a ChirpAgent draft. With all draft prices at 0, drafts are free.",
                "naira", 0, 1_000_000, integer=True),
        Tunable("DRAFT_QUESTION_PRICE", "Draft price per question", "Added for each question in the assignment.",
                "naira", 0, 100_000, integer=True),
        Tunable("DRAFT_LENGTH_PRICE", "Draft price per 100 words", "Added for every full 100 words in the assignment.",
                "naira", 0, 100_000, integer=True),
        Tunable("DRAFT_RUSH_HOURS", "Rush window", "A draft asked for this close to the deadline costs more.",
                "hours", 0, 720, integer=True),
        Tunable("PRINT_BASE_PRICE", "Print base price", "Charged once per print request. With all print prices at 0, printing is free.",
                "naira", 0, 100_000, integer=True),
        Tunable("PRINT_COPY_PRICE", "Print price per copy", "Added for each copy.", "naira", 0, 100_000, integer=True),
        Tunable("PRINT_PAGE_PRICE", "Print price per page", "Added for each page of each copy (PDFs only; other files count as one page).",
                "naira", 0, 10_000, integer=True),
        Tunable("DRAFT_RUSH_PERCENT", "Rush fee", "Added to the price inside the rush window.",
                "percent", 0, 500, integer=True),
    ]
}


async def get(session: Optional[AsyncSession], key: str) -> Number:
    """Saved value if valid, else the .env default. Never raises."""
    tunable = TUNABLES[key]
    if session is not None:
        try:
            raw = await SettingsRepository(session).get(tunable.setting_key)
            if raw is not None:
                return tunable.parse(raw)
        except Exception:
            pass
    return tunable.default


async def describe(session: AsyncSession) -> list[dict]:
    repo = SettingsRepository(session)
    rows = []
    for t in TUNABLES.values():
        raw = await repo.get(t.setting_key)
        rows.append({
            "key": t.key, "label": t.label, "description": t.description, "unit": t.unit,
            "min": t.minimum, "max": t.maximum, "default": t.default,
            "value": await get(session, t.key), "customised": raw is not None,
        })
    return rows
