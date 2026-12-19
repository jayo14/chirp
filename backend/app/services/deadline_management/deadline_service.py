import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
import pytz
from backend.app.core.config import settings


# A deadline with a date but no stated time is stored as 23:59:59 local. No one can type that second, so it marks
# "due that day" without inventing a submission time.
_DATE_ONLY = (23, 59, 59)
_DAY_BEFORE_REMINDER_HOUR = 17
_DUE_DAY_REMINDER_HOUR = 8


class DeadlineService:
    def __init__(self, timezone_name: Optional[str] = None):
        self.tz_name = timezone_name or settings.TIMEZONE or "Africa/Lagos"
        self.tz = pytz.timezone(self.tz_name)

    def has_time(self, utc_dt: datetime) -> bool:
        """False when only the date of the deadline was stated."""
        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        local = utc_dt.astimezone(self.tz)
        return (local.hour, local.minute, local.second) != _DATE_ONLY

    def date_only(self, utc_dt: datetime) -> datetime:
        """The same local day with no submission time."""
        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        day = utc_dt.astimezone(self.tz).date()
        return self.tz.localize(datetime(day.year, day.month, day.day, *_DATE_ONLY)).astimezone(pytz.UTC)

    def states_time(self, text: str) -> bool:
        low = (text or "").lower()
        return bool(self._TIME_AMPM.search(low) or self._TIME_24H.search(low) or re.search(
            r"\b(midnight|noon|o'?clock|in \d+ (hours?|hrs?|minutes?|mins?))\b|\b\d{1,2}\s*[ap]\.m\b", low))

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
            if match.group(4):
                hour, minute, second = int(match.group(4)), int(match.group(5)), int(match.group(6) or 0)
            else:
                hour, minute, second = _DATE_ONLY

            local_dt = self.tz.localize(datetime(year, month, day, hour, minute, second))
            utc_dt = local_dt.astimezone(pytz.UTC)
            return utc_dt, False

        # Natural phrases anywhere in the text: "today", "by friday 5pm", "20 Dec", "submit 3/12 at 9:30am"
        return self._parse_phrase(clean)

    # ---- natural-language deadlines -------------------------------------------------------------------------
    _MONTHS = {
        "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6, "july": 7, "august": 8,
        "september": 9, "october": 10, "november": 11, "december": 12,
        "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "sept": 9,
        "oct": 10, "nov": 11, "dec": 12,
    }
    _WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    _MONTH_NAMES = "|".join(sorted(_MONTHS, key=len, reverse=True))
    _DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:of\s+)?({_MONTH_NAMES})\b(?:,?\s*(\d{{4}}))?")
    _MONTH_DAY = re.compile(rf"\b({_MONTH_NAMES})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s*(\d{{4}}))?")
    _NUMERIC_DATE = re.compile(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b")
    _TIME_AMPM = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b")
    _TIME_24H = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")

    def _local_date(self, day: int, month: int, year: Optional[int], today):
        from datetime import date
        try:
            if year:
                return date(year + 2000 if year < 100 else year, month, day)
            candidate = date(today.year, month, day)
            return candidate if candidate >= today - timedelta(days=1) else date(today.year + 1, month, day)
        except ValueError:
            return None

    def _parse_phrase(self, text: str) -> Tuple[Optional[datetime], bool]:
        low = text.lower()
        now_local = datetime.now(self.tz)
        today = now_local.date()

        hour = minute = None
        if (m := self._TIME_AMPM.search(low)):
            h = int(m.group(1))
            if 1 <= h <= 12:
                hour = h % 12 + (12 if m.group(3) == "pm" else 0)
                minute = int(m.group(2) or 0)
        elif (m := self._TIME_24H.search(low)):
            hour, minute = int(m.group(1)), int(m.group(2))
        elif re.search(r"\bmidnight\b", low):
            hour, minute = 23, 59
        elif re.search(r"\bnoon\b", low):
            hour, minute = 12, 0

        target = None
        if re.search(r"\b(today|tonight|this evening|end of (the )?day|eod)\b", low):
            target = today
        elif re.search(r"\b(tomorrow|tmrw|tmr)\b", low):
            target = today + timedelta(days=1)
        else:
            for idx, day_name in enumerate(self._WEEKDAYS):
                if re.search(rf"\b{day_name}\b", low):
                    ahead = (idx - now_local.weekday() + 7) % 7 or 7
                    target = today + timedelta(days=ahead)
                    break
        if target is None and (m := self._DAY_MONTH.search(low)):
            target = self._local_date(int(m.group(1)), self._MONTHS[m.group(2)], int(m.group(3)) if m.group(3) else None, today)
        if target is None and (m := self._MONTH_DAY.search(low)):
            target = self._local_date(int(m.group(2)), self._MONTHS[m.group(1)], int(m.group(3)) if m.group(3) else None, today)
        if target is None and (m := self._NUMERIC_DATE.search(low)):  # Nigerian convention: day/month
            target = self._local_date(int(m.group(1)), int(m.group(2)), int(m.group(3)) if m.group(3) else None, today)

        if target is None:
            return None, True  # no date we can trust: the caller should ask

        second = 0
        if hour is None:
            hour, minute, second = _DATE_ONLY
        local_dt = self.tz.localize(datetime(target.year, target.month, target.day, hour, minute or 0, second))
        return local_dt.astimezone(pytz.UTC), False

    def format_deadline_friendly(self, utc_dt: Optional[datetime]) -> str:
        """Short, human form for chat cards: "Today, 11:59 PM", "Tomorrow, 5:00 PM", "Friday, 5:00 PM", "Fri 18 Dec, 5:00 PM"."""
        if not utc_dt:
            return "not stated yet"
        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        local = utc_dt.astimezone(self.tz)
        today = datetime.now(self.tz).date()
        clock = f", {local.strftime('%I:%M %p').lstrip('0')}" if self.has_time(utc_dt) else ""
        days = (local.date() - today).days
        if days == 0:
            day = "Today"
        elif days == 1:
            day = "Tomorrow"
        elif 1 < days < 7:
            day = local.strftime("%A")
        else:
            day = local.strftime("%a %d %b").replace(" 0", " ") + (f" {local.year}" if local.year != today.year else "")
        return f"{day}{clock}" + (" (passed)" if days < 0 else "")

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
        return local_dt.strftime("%A, %d %B %Y, %I:%M %p WAT" if self.has_time(utc_dt) else "%A, %d %B %Y")

    def format_deadline_short(self, utc_dt: Optional[datetime]) -> str:
        if not utc_dt:
            return "TBD"

        if utc_dt.tzinfo is None:
            utc_dt = pytz.UTC.localize(utc_dt)
        else:
            utc_dt = utc_dt.astimezone(pytz.UTC)

        local_dt = utc_dt.astimezone(self.tz)
        return local_dt.strftime("%A, %d %b, %I:%M %p" if self.has_time(utc_dt) else "%A, %d %b")

    def date_only_reminders(self, utc_dt: datetime) -> list:
        day = utc_dt.astimezone(self.tz).date()
        return [
            self.tz.localize(datetime(at.year, at.month, at.day, hour)).astimezone(pytz.UTC)
            for at, hour in ((day - timedelta(days=1), _DAY_BEFORE_REMINDER_HOUR), (day, _DUE_DAY_REMINDER_HOUR))
        ]

    def calculate_reminder_time(
        self,
        deadline_utc: datetime,
        reminder_hours: int = settings.DEFAULT_REMINDER_HOURS,
    ) -> Optional[datetime]:
        """
        The next reminder still to be sent for a deadline, or None.

        With a stated time: 24 hours before it (shortly from now if that has passed). With only a date: 5 PM the day
        before, then 8 AM on the day; once both have passed there is nothing left to send.
        """
        if not deadline_utc:
            return None

        if deadline_utc.tzinfo is None:
            deadline_utc = pytz.UTC.localize(deadline_utc)

        if not self.has_time(deadline_utc):
            return next((at for at in self.date_only_reminders(deadline_utc) if at > datetime.now(timezone.utc)), None)

        reminder_utc = deadline_utc - timedelta(hours=reminder_hours)
        now_utc = datetime.now(timezone.utc)

        if reminder_utc <= now_utc:
            # If deadline is very soon (e.g. within 24h), send reminder shortly if deadline is still in future
            if deadline_utc > now_utc:
                return now_utc + timedelta(minutes=2)
            return None

        return reminder_utc
