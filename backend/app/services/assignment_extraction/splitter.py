"""Splits one message that covers several courses into one piece of text per course.

    "- ICT 305: work on week 1-3, submit Thursday. - For CSC 311: attempt week 1-7, submit Thursday."
        -> ICT 305: "ICT 305: work on week 1-3, submit Thursday."
           CSC 311: "For CSC 311: attempt week 1-7, submit Thursday."

It only splits when the message really is a list of separate pieces of work. A timetable, a single assignment that
mentions another course in passing, or a long list of codes stays whole, because a wrong split buries the admin in
junk cards while a missed split costs only one extra edit.
"""
import re
from dataclasses import dataclass
from typing import Dict, List

from backend.app.services.assignment_extraction.heuristics import course_mentions
from backend.app.services.course_resolution import display_code

MIN_COURSES = 2
MAX_COURSES = 5  # beyond this it is a timetable or notice, not a set of assignments

# Codes joined like "SEN 301/CSC 309", "ICT 305 & CSC 311" or "CSC 301, CSC 302" are one joint piece of work.
_JOINER = re.compile(r"^\s*(?:/|&|\+|,|and|or)?\s*$", re.I)
# A piece only counts as work to do when the wording asks for something to be handed in. A timetable line
# ("ICT 305 practical from 10 to 12") or a notice does not.
_SUBMIT_WORD = re.compile(r"submi|hand(?:ing)?[\s-]?in\b|turn(?:ing)?[\s-]?in\b|\bdue\b|deadline|upload|send(?:ing)? (?:it )?in\b", re.I)

# Where a piece of text begins: after a line break, a sentence end, a comma, or a bullet dash (not a colon: "CSC 301: see ...").
_BOUNDARY = re.compile(r"\n|[.!?;]\s+|,\s+|\s[-–•*]\s+|^\s*[-–•*]\s+")


_TRAILING_CONNECTIVE = re.compile(r"[\s,.;]*\b(also|and|then|plus|too)\b[\s,.;]*$", re.I)
_CODE_WORDS = re.compile(r"[A-Za-z]{2,4}\s?-?\d{3,4}")
MIN_WORDS = 3  # beyond the course codes themselves: "CSC 301 assignment" alone says nothing


@dataclass
class CourseSegment:
    code: str  # "CSC 301"
    text: str


@dataclass
class CourseSplit:
    segments: List[CourseSegment]
    shared: str = ""  # a deadline sentence that belongs to every piece ("Both due tomorrow", "Due friday:")


_WHEN = re.compile(
    r"\b(today|tonight|tomorrow|tmrw|tmr|monday|tuesday|wednesday|thursday|friday|saturday|sunday|midnight|noon|eod|"
    r"next week|this week|end of (?:the )?day|\d{1,2}(?::\d{2})?\s*(?:am|pm)|"
    r"\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b", re.I)
_SENTENCES = re.compile(r"(?<=[.!?])\s+|\n+")
MAX_SHARED_WORDS = 10


def _shared_deadline(sentence: str) -> bool:
    """A sentence that gives one deadline for everything: a bare date ("Tomorrow") or "both due tomorrow"."""
    words = sentence.split()
    if not words or len(words) > MAX_SHARED_WORDS or course_mentions(sentence) or not _WHEN.search(sentence):
        return False
    return bool(_SUBMIT_WORD.search(sentence)) or len(words) <= 3


def _piece_start(text: str, floor: int, mention_start: int) -> tuple:
    """(start, via_comma) of the sentence, bullet or list entry that holds the course code at `mention_start`."""
    last, via_comma = floor, False
    for m in _BOUNDARY.finditer(text, floor, mention_start):
        last, via_comma = m.end(), m.group(0).startswith(",")
    return last, via_comma


def split_by_course(text: str) -> List[CourseSegment]:
    """One segment per course, or [] when the message should stay a single assignment."""
    return split_message(text).segments


def split_message(text: str) -> CourseSplit:
    """The pieces of a multi-course message plus any deadline sentence that applies to all of them."""
    text = (text or "").strip()
    mentions = course_mentions(text)
    if len({m[0] for m in mentions}) < MIN_COURSES:
        return CourseSplit([])

    # Group neighbouring codes that are only separated by "/", "&", "and" ...
    groups: List[List[tuple]] = [[mentions[0]]]
    for m in mentions[1:]:
        gap = text[groups[-1][-1][2]:m[1]]
        if len(gap) <= 6 and _JOINER.match(gap):
            groups[-1].append(m)
        else:
            groups.append([m])

    starts, commas = [], []
    floor = 0
    for g in groups:
        start, via_comma = _piece_start(text, floor, g[0][1])
        starts.append(start)
        commas.append(via_comma)
        floor = g[-1][2]
    pieces = []  # (codes, text, asks_to_submit)
    carries = False  # does the verb of the previous list entry ("we are submitting A, B, C") reach this one?
    for i, g in enumerate(groups):
        end = starts[i + 1] if i + 1 < len(groups) else len(text)
        piece = _TRAILING_CONNECTIVE.sub("", text[starts[i]:end].strip(" \n-–•*,;"))
        lead = text[starts[i]:g[0][1]]
        carries = bool(_SUBMIT_WORD.search(lead)) or (commas[i] and carries)
        pieces.append(([c for c, _, _ in g], piece, bool(_SUBMIT_WORD.search(piece)) or carries))

    # A deadline said once for the whole message sits in front of the first piece ("Due friday: ...") or behind the
    # last ("... Both due tomorrow"). Take it out of the piece it landed in so it can apply to all of them.
    shared = []
    lead = text[:groups[0][0][1]]
    if lead.rstrip().endswith(":") and _shared_deadline(lead.rstrip(" :")):
        starts[0] = groups[0][0][1]  # "Due friday 5pm: CSC 301 ..." the part before the colon is for everyone
        pieces[0] = (pieces[0][0], text[starts[0]:starts[1] if len(starts) > 1 else len(text)].strip(" \n-–•*,;"), pieces[0][2])
    opening = text[:starts[0]].strip(" :")
    if opening and _shared_deadline(opening):
        shared.append(opening)
    codes, last, asks = pieces[-1]
    sentences = [x for x in _SENTENCES.split(last) if x.strip()]
    if len(sentences) >= 2 and _shared_deadline(sentences[-1]):
        shared.append(sentences[-1].strip())
        pieces[-1] = (codes, " ".join(sentences[:-1]).strip(), asks)

    # Each course gets every piece that mentions it; two pieces for one course become one card.
    per_course: Dict[str, List[str]] = {}
    for codes, piece, asks in pieces:
        if not asks or len(_CODE_WORDS.sub(" ", piece).split()) < MIN_WORDS:
            continue  # a schedule line, a greeting or a bare label: nothing to hand in
        for code in codes:
            if piece not in per_course.setdefault(code, []):
                per_course[code].append(piece)
    if not (MIN_COURSES <= len(per_course) <= MAX_COURSES):
        return CourseSplit([])
    return CourseSplit([CourseSegment(display_code(code), "\n\n".join(parts)) for code, parts in per_course.items()],
                       " ".join(shared))
