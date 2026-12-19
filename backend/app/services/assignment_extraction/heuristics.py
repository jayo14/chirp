"""Best-effort assignment extraction that needs no AI: used when every AI provider fails.

It reads the course code, a short title and any deadline phrase straight from the message, so the admin still gets a
useful card (and a question about the deadline when there isn't one) instead of an error.
"""
import re
from typing import List, Optional

from backend.app.schemas.assignment import ExtractedAssignmentInfo
from backend.app.services.deadline_management.deadline_service import DeadlineService

UNKNOWN_COURSE = "UNKNOWN"

_COURSE_RE = re.compile(r"\b([A-Za-z]{2,4})\s?-?(\d{3,4})\b")
_NOT_COURSES = {
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "page", "pages",
    "fig", "figure", "year", "week", "day", "from", "with", "room", "hall", "pdf", "mb", "kb", "item", "part",
    # small words that sit before a number: "submit by 2026-12-20", "at 1700", "no 123"
    "by", "at", "in", "on", "to", "of", "no", "is", "or", "an", "as", "if", "it", "us", "we", "he", "me", "my", "up",
    "so", "do", "go", "be", "am", "pm", "id", "tel", "ph", "the", "for", "and", "not", "now", "due", "end", "set",
}


def _is_year(number: str) -> bool:
    """A four-digit 19xx or 20xx is a year, never a course level ("NYSC 2023", "by 2026")."""
    return len(number) == 4 and 1900 <= int(number) <= 2100
_DEADLINE_WORDS = re.compile(
    r"\b(submission|submit|submitted|due|deadline|by|before|on|is|for|today|tonight|tomorrow|tmrw|tmr|eod|"
    r"this evening|end of (?:the )?day|midnight|noon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
    r"\d{1,2}(?::\d{2})?\s*(?:am|pm))\b",
    re.I,
)


def find_course_codes(text: str) -> List[str]:
    """Course codes mentioned in the text, normalised like "SEN301"."""
    found = []
    for prefix, number in _COURSE_RE.findall(text or ""):
        if prefix.lower() not in _NOT_COURSES and not _is_year(number):
            found.append(f"{prefix.upper()}{number}")
    return found


def course_mentions(text: str) -> List[tuple]:
    """Every course code in the text with where it sits: (normalised code, start, end), in order."""
    return [
        (f"{m.group(1).upper()}{m.group(2)}", m.start(), m.end())
        for m in _COURSE_RE.finditer(text or "")
        if m.group(1).lower() not in _NOT_COURSES and not _is_year(m.group(2))
    ]


_QUESTION_START = re.compile(
    r"^\s*(?:(?:thank(?:s| you)|ok(?:ay)?|please|pls|hello|hi|hey|good \w+)[\s,.!-]*)*"
    r"(do|does|did|is|are|was|were|will|can|could|should|have|has|any|anyone|anybody|who|what|when|where|which|how|why)\b",
    re.I,
)


def looks_like_question(text: str) -> bool:
    """Someone asking about assignments ("Do we have assignment to submit?") is not announcing one."""
    clean = (text or "").strip()
    if not clean or len(clean) > 200:
        return False
    return "?" in clean[-6:] or bool(_QUESTION_START.match(clean))


_REQUEST_CUE = re.compile(
    r"\b(drop|abeg|abegi|pls|plz|please|anyone|anybody|any one|who (?:has|get|got|fit)|do we|have we|we have|"
    r"where|wetin|nobody|no ?body|no one|still waiting|waiting for|resend|repost|send|share|post|upload|put)\b",
    re.I,
)
_ASSIGNMENT_WORD = re.compile(r"assign|homework|question|quiz|test|project|deadline|submission|submit", re.I)


def is_request_for_assignment(text: str) -> bool:
    """Someone asking for the questions ("make person drop all assignment questions abeg") is not handing them in."""
    clean = (text or "").strip()
    if not clean or len(clean) > 200 or clean[:1] in "/!":
        return False
    return bool(_REQUEST_CUE.search(clean)) and bool(_ASSIGNMENT_WORD.search(clean)) and clean.count("\n") < 2


_WORK_WORD = re.compile(
    r"assign|homework|home.?work|submi|deadline|\bdue\b|project|quiz|\btest\b|exam|exercise|question|report|essay|"
    r"practical|\blab\b|workbook|work-?book|logbook|log-?book|present|seminar|take.?home|worksheet|tutorial|handout|task|week \d",
    re.I,
)


def has_assignment_substance(text: str, deadline_service: Optional[DeadlineService] = None) -> bool:
    """True when a text could be an assignment itself: a course code, a deadline, or a real body of text.

    A short line that mentions "questions" or "assignment" but names no course and no time is a remark, not an
    assignment, however the AI labelled it.
    """
    clean = (text or "").strip()
    if not clean:
        return False
    if find_course_codes(clean):
        return True
    # A bare day or time ("Friday me don move sha") is chatter; it only counts next to a word about the work itself.
    if (deadline_service is not None and _WORK_WORD.search(clean)
            and deadline_service.parse_deadline(clean)[0] is not None):
        return True
    lines = [ln for ln in clean.splitlines() if ln.strip()]
    return len(lines) >= 3 or len(clean) > 220


_CUES = re.compile(
    r"assign|homework|home.?work|submi|deadline|\bdue\b|project|quiz|\btest\b|exam|exercise|question|problem|report|essay|"
    r"practical|\blab\b|present|seminar|take.?home|term paper|worksheet|tutorial sheet|handout|attach|solve|write|answer|"
    r"read|chapter|moved|postpone|extend|cancel|resched|pushed|brought forward|no longer|"
    r"today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?::\d{2})?\s*(?:am|pm)|"
    r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b",
    re.I,
)


def worth_classifying(text: str) -> bool:
    """False for chatter with no assignment cue at all, so no AI call (and no tokens) is spent on it.

    Deliberately generous: a missed announcement costs far more than an extra classification.
    """
    clean = (text or "").strip()
    return bool(clean) and (bool(find_course_codes(clean)) or bool(_CUES.search(clean)))


def normalise_course(code: Optional[str]) -> str:
    return re.sub(r"[\s-]+", "", (code or "")).upper()


def _title_from(text: str, code_match: Optional[re.Match]) -> str:
    first_line = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    if code_match:
        first_line = first_line.replace(code_match.group(0), " ")
    cleaned = re.sub(r"^[\W_]+", "", first_line)
    cleaned = re.sub(r"\b(assignment|homework)\b\s*[:\-–]?\s*", "", cleaned, count=1, flags=re.I) if len(cleaned.split()) > 3 else cleaned
    cleaned = _DEADLINE_WORDS.sub(" ", cleaned) if len(cleaned.split()) > 4 else cleaned
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .,:;-–!?")
    if not cleaned:
        return "Assignment"
    cleaned = cleaned[:80].rstrip()
    return cleaned[0].upper() + cleaned[1:]


def heuristic_extract(text: str, deadline_service: DeadlineService) -> ExtractedAssignmentInfo:
    text = (text or "").strip()
    match = next((m for m in _COURSE_RE.finditer(text)
                  if m.group(1).lower() not in _NOT_COURSES and not _is_year(m.group(2))), None)
    course = f"{match.group(1).upper()} {match.group(2)}" if match else UNKNOWN_COURSE
    deadline_utc, _ = deadline_service.parse_deadline(text)
    return ExtractedAssignmentInfo(
        course_code=course,
        course_title=None,
        assignment_title=_title_from(text, match),
        description=text or "No text was sent with this assignment.",
        questions=[],
        submission_instructions=None,
        deadline_iso=deadline_utc.astimezone(deadline_service.tz).strftime(
            "%Y-%m-%d %H:%M" if deadline_service.has_time(deadline_utc) else "%Y-%m-%d") if deadline_utc else None,
        deadline_clarification_needed=deadline_utc is None,
        confidence=0.4,
        notes_or_warnings="Read without AI (providers unavailable).",
    )
