"""Works out which course a message is about, and how sure Chirp is.

Every clue is a piece of evidence with a probability that the course is right. Clues for the same course combine
(two independent 0.8 clues make 0.96), and the best course decides what Chirp does:

* certain enough  -> use it
* somewhat likely -> keep it as a suggestion and ask the admin to confirm
* nothing likely  -> ask which course, listing the courses Chirp knows

So a weak guess is never saved as fact, and a strong one never costs the admin a question.
"""
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Dict, Iterable, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.admin_resource import AdminResource
from backend.app.models.assignment import Assignment
from backend.app.models.source import AssignmentSource
from backend.app.services.assignment_extraction.heuristics import UNKNOWN_COURSE, find_course_codes, normalise_course

USE_AT = 0.80   # at or above: trust it
ASK_AT = 0.35   # at or above (but below USE_AT): suggest it and ask
RECENT_HOURS = 6

# How much each kind of clue is worth on its own.
EXPLICIT_IN_TEXT = 0.95        # the message names exactly one course
EXPLICIT_AMONG_SEVERAL = 0.50  # it names several: each is a candidate
AI_AGREES_WITH_TEXT = 0.90     # the AI read the same code the text contains
AI_ALONE_MAX = 0.70            # the AI named a course the text does not contain
AI_FROM_FILE_MAX = 0.85        # ... but a photo or file was read, so the text alone proves little
# The AI's own certainty moves its score between a floor and a ceiling: floor + slope * confidence.
AI_ALONE_FLOOR, AI_ALONE_SLOPE = 0.40, 0.35
AI_FILE_FLOOR, AI_FILE_SLOPE = 0.50, 0.40
GROUP_HAS_ONE_COURSE = 0.80
GROUP_HAS_MANY = 0.25          # per course, when the group holds several
SENDER_RECENT = 0.55


@dataclass
class Evidence:
    code: str       # normalised, e.g. "CSC301"
    score: float
    source: str     # short reason shown to admins and logs


@dataclass
class CourseDecision:
    action: str                       # "use" or "ask"
    code: Optional[str]               # best course ("CSC 301"), None when nothing is likely
    score: float                      # certainty of `code`, 0..1
    alternatives: List[Tuple[str, float]] = field(default_factory=list)
    reasons: List[str] = field(default_factory=list)

    @property
    def percent(self) -> int:
        return round(self.score * 100)


_FULL_CODE = re.compile(r"^[A-Z]{2,4}\d{3,4}$")


def is_full_code(code: Optional[str]) -> bool:
    """"CSC 301" is a course; "CSC" alone (the AI heard only the department) is not."""
    return bool(_FULL_CODE.match(normalise_course(code)))


def display_code(code: str) -> str:
    """"CSC301" -> "CSC 301"."""
    clean = normalise_course(code)
    i = next((n for n, ch in enumerate(clean) if ch.isdigit()), len(clean))
    return f"{clean[:i]} {clean[i:]}".strip()


def combine(evidence: Iterable[Evidence]) -> Dict[str, Tuple[float, List[str]]]:
    """Independent clues for one course add up: 1 - product of the doubts."""
    doubt: Dict[str, float] = {}
    why: Dict[str, List[str]] = {}
    for e in evidence:
        if not e.code or e.code == UNKNOWN_COURSE or e.score <= 0:
            continue
        doubt[e.code] = doubt.get(e.code, 1.0) * (1.0 - min(e.score, 0.99))
        why.setdefault(e.code, []).append(e.source)
    return {code: (1.0 - d, why[code]) for code, d in doubt.items()}


def decide(evidence: Iterable[Evidence], use_at: float = USE_AT, ask_at: float = ASK_AT) -> CourseDecision:
    ranked = sorted(combine(evidence).items(), key=lambda kv: kv[1][0], reverse=True)
    if not ranked:
        return CourseDecision("ask", None, 0.0)
    (code, (score, reasons)), rest = ranked[0], ranked[1:]
    alternatives = [(display_code(c), round(s, 2)) for c, (s, _) in rest[:3]]
    # A close runner-up means the best guess is not really ahead: never act on it alone.
    if rest and rest[0][1][0] >= score - 0.1 and score < 0.97:
        score = min(score, use_at - 0.01)
    if score >= use_at:
        return CourseDecision("use", display_code(code), round(score, 2), alternatives, reasons)
    if score >= ask_at:
        return CourseDecision("ask", display_code(code), round(score, 2), alternatives, reasons)
    return CourseDecision("ask", None, round(score, 2), alternatives, reasons)


def text_evidence(text: str, ai_course: Optional[str], ai_confidence: float, has_file: bool) -> List[Evidence]:
    found = list(dict.fromkeys(normalise_course(c) for c in find_course_codes(text or "")))
    out = [Evidence(c, EXPLICIT_IN_TEXT if len(found) == 1 else EXPLICIT_AMONG_SEVERAL, "named in the message") for c in found]
    ai = normalise_course(ai_course)
    if ai and ai != UNKNOWN_COURSE and is_full_code(ai):
        if ai in found:
            out.append(Evidence(ai, AI_AGREES_WITH_TEXT, "the AI read the same course"))
        else:
            conf = max(0.0, min(ai_confidence, 1.0))
            if has_file:
                score, why = min(AI_FROM_FILE_MAX, AI_FILE_FLOOR + AI_FILE_SLOPE * conf), "the AI read it from the file"
            else:
                score, why = min(AI_ALONE_MAX, AI_ALONE_FLOOR + AI_ALONE_SLOPE * conf), "the AI's reading"
            out.append(Evidence(ai, score, why))
    return out


async def context_evidence(
    session: AsyncSession, chat_jid: str, is_group: bool, sender_jid: str, now: Optional[datetime] = None,
) -> List[Evidence]:
    """Clues from where the message came from and what its sender posted lately."""
    out: List[Evidence] = []
    if is_group:
        rows = (await session.execute(select(AdminResource).where(
            AdminResource.kind == "classes", AdminResource.status == "active"))).scalars().all()
        codes = [
            normalise_course(str((r.data or {}).get("course_code", "")))
            for r in rows if str((r.data or {}).get("group_jid", "")).strip() == chat_jid
        ]
        codes = [c for c in dict.fromkeys(codes) if c and not c.startswith("CLASS")]
        for c in codes:
            out.append(Evidence(c, GROUP_HAS_ONE_COURSE if len(codes) == 1 else GROUP_HAS_MANY, "this group's course"))
    since = (now or datetime.now(timezone.utc)) - timedelta(hours=RECENT_HOURS)
    recent = (await session.execute(
        select(Assignment.course_code)
        .join(AssignmentSource, AssignmentSource.assignment_id == Assignment.id)
        .where(AssignmentSource.sender_jid == sender_jid, Assignment.created_at >= since)
        .order_by(Assignment.created_at.desc()).limit(1))).scalars().first()
    if recent and normalise_course(recent) not in ("", UNKNOWN_COURSE):
        out.append(Evidence(normalise_course(recent), SENDER_RECENT, "what this sender posted recently"))
    return out


async def known_courses(session: AsyncSession, limit: int = 6) -> List[str]:
    """Courses Chirp has seen lately, for "which course?" suggestions."""
    rows = (await session.execute(
        select(Assignment.course_code).order_by(Assignment.created_at.desc()).limit(80))).scalars().all()
    seen: Dict[str, None] = {}
    for code in rows:
        n = normalise_course(code)
        if n and n != UNKNOWN_COURSE and not n.startswith("CLASS") and n != "MANUALREVIEW":
            seen.setdefault(n)
    return [display_code(c) for c in list(seen)[:limit]]


async def resolve_course(
    session: AsyncSession, *, text: str, ai_course: Optional[str], ai_confidence: float, has_file: bool,
    chat_jid: str, is_group: bool, sender_jid: str,
) -> CourseDecision:
    evidence = text_evidence(text, ai_course, ai_confidence, has_file)
    evidence += await context_evidence(session, chat_jid, is_group, sender_jid)
    return decide(evidence)
