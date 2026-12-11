import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
import pytz
from backend.app.core.config import settings


_MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6, "july": 7,
    "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8,
    "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}
_MONTH_NAMES = "|".join(sorted(_MONTHS, key=len, reverse=True))
_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?({_MONTH_NAMES})\b(?:,?\s+(\d{{4}}))?")
_MONTH_DAY = re.compile(rf"\b({_MONTH_NAMES})\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s+(\d{{4}}))?")
_TIME_12H = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\b")
_TIME_24H = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")


def extract_time_of_day(lower: str) -> Optional[Tuple[int, int]]:
    """Pull an explicit time such as '11:59pm', '5 pm', '17:00', 'noon' or 'midnight'."""
    m = _TIME_12H.search(lower)
    if m:
        hour, minute = int(m.group(1)), int(m.group(2) or 0)
        if 1 <= hour <= 12 and minute < 60:
            hour = hour % 12 + (12 if m.group(3) == "p" else 0)
            return hour, minute
    m = _TIME_24H.search(lower)
    if m:
        return int(m.group(1)), int(m.group(2))
    if re.search(r"\bnoon\b", lower):
        return 12, 0
    if re.search(r"\bmidnight\b", lower):
        return 23, 59
    if re.search(r"\b(end of day|eod|close of business|cob)\b", lower):
        return 17, 0
    return None


class DeadlineService:
    def __init__(self, timezone_name: Optional[str] = None):
        self.tz_name = timezone_name or settings.TIMEZONE or "Africa/Lagos"
        self.tz = pytz.timezone(self.tz_name)

    def parse_deadline(self, deadline_str: Optional[str]) -> Tuple[Optional[datetime], bool]:
        """
        Parses a deadline string into a UTC datetime, interpreting local time as Africa/Lagos.
        Returns: (utc_datetime, clarification_needed)
        """
        if not deadline_str or not deadline_str.strip():
            return None, True

        clean = deadline_str.strip()

        # Handle ISO format e.g. "2026-11-23T17:00:00" or "2026-11-23 17:00"
        iso_pattern = r"^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$"
        match = re.match(iso_pattern, clean)

        if match:
            year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
            hour = int(match.group(4)) if match.group(4) else 17  # default to 5 PM
            minute = int(match.group(5)) if match.group(5) else 0
            second = int(match.group(6)) if match.group(6) else 0

            local_dt = self.tz.localize(datetime(year, month, day, hour, minute, second))
            utc_dt = local_dt.astimezone(pytz.UTC)
            return utc_dt, False

        # Handle "Tomorrow" or relative words
        now_local = datetime.now(self.tz)
        clean_lower = clean.lower()

        hour, minute = extract_time_of_day(clean_lower) or (17, 0)

        def at(target) -> Tuple[Optional[datetime], bool]:
            local_dt = self.tz.localize(datetime(target.year, target.month, target.day, hour, minute, 0))
            return local_dt.astimezone(pytz.UTC), False

        # Explicit calendar dates: "20 November", "Nov 20th 2026"
        for pattern, day_idx, month_idx in ((_DAY_MONTH, 1, 2), (_MONTH_DAY, 2, 1)):
            dm = pattern.search(clean_lower)
            if dm:
                day, month = int(dm.group(day_idx)), _MONTHS[dm.group(month_idx)]
                year = int(dm.group(3)) if dm.group(3) else now_local.year
                try:
                    target = datetime(year, month, day)
                except ValueError:
                    return None, True
                if not dm.group(3) and target.date() < now_local.date():
                    target = target.replace(year=year + 1)
                return at(target)

        if re.search(r"\btomorrow\b", clean_lower):
            return at(now_local + timedelta(days=1))

        days_of_week = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        for idx, day_name in enumerate(days_of_week):
            if re.search(rf"\b{day_name}\b", clean_lower):
                days_ahead = (idx - now_local.weekday() + 7) % 7
                if days_ahead == 0:
                    days_ahead = 7
                if re.search(rf"\bnext\s+{day_name}\b", clean_lower) and days_ahead <= 3:
                    days_ahead += 7
                return at(now_local + timedelta(days=days_ahead))

        # If unable to parse deterministically, flag for clarification
        return None, True

    def format_deadline_for_display(self, utc_dt: Optional[datetime]) -> str:
        """
        Formats UTC datetime for student-facing announcements in Africa/Lagos timezone.
        Example: "Monday, 23 November 2026, 5:00 PM WAT" or "TBD (Clarification needed)"
        """
        if not utc_dt:
            return "To be announced / Clarification needed"

        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        else:
            utc_dt = utc_dt.astimezone(pytz.UTC)

        local_dt = utc_dt.astimezone(self.tz)
        return local_dt.strftime("%A, %d %B %Y, %I:%M %p WAT")

    def format_deadline_short(self, utc_dt: Optional[datetime]) -> str:
        if not utc_dt:
            return "TBD"

        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        else:
            utc_dt = utc_dt.astimezone(pytz.UTC)

        local_dt = utc_dt.astimezone(self.tz)
        return local_dt.strftime("%A, %d %b, %I:%M %p")

    def calculate_reminder_time(
        self,
        deadline_utc: datetime,
        reminder_hours: int = settings.DEFAULT_REMINDER_HOURS,
    ) -> Optional[datetime]:
        """
        Calculates when the reminder should be sent (typically 24 hours before deadline).
        If the reminder time is already in the past, returns now + 5 minutes.
        """
        if not deadline_utc:
            return None

        if deadline_utc.tzinfo is None:
            deadline_utc = pytz.UTC.localize(deadline_utc)

        reminder_utc = deadline_utc - timedelta(hours=reminder_hours)
        now_utc = datetime.now(timezone.utc)

        if reminder_utc <= now_utc:
            # If deadline is very soon (e.g. within 24h), send reminder shortly if deadline is still in future
            if deadline_utc > now_utc:
                return now_utc + timedelta(minutes=2)
            return None

        return reminder_utc
