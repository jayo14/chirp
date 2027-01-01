"""Every message Chirp sends to admins, in one place so the chat stays consistent: short, scannable, one idea per line.

WhatsApp bots on a personal number cannot send real buttons, so actions are either a tappable wa.me link
(one tap fills in the command) or a plain "reply yes / no" that the orchestrator understands.
"""
import re
from typing import Iterable, List, Optional

from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.services.command_links import link
from backend.app.services.deadline_management.deadline_service import DeadlineService

_UNKNOWN_COURSES = {"", "UNKNOWN", "MANUAL_REVIEW"}
_REF_RE = re.compile(r"Ref:?\s*`?([A-Z0-9]{6})`?")


def ref_from_quoted(text: Optional[str]) -> Optional[str]:
    """The assignment code printed on a card, when an admin replies to that card."""
    match = _REF_RE.search(text or "")
    return match.group(1) if match else None


def course_name(assignment: Assignment) -> str:
    code = (assignment.course_code or "").strip()
    return "Course unknown" if code.upper() in _UNKNOWN_COURSES else code


def _headline(assignment: Assignment) -> str:
    return f"*{course_name(assignment)}* · {assignment.title}"


def _snippet(assignment: Assignment, limit: int = 280) -> str:
    if assignment.questions:
        shown = [q.strip() for q in assignment.questions[:4] if q and q.strip()]
        lines = [f"{i}. {q[:120]}" for i, q in enumerate(shown, 1)]
        if len(assignment.questions) > 4:
            lines.append(f"…and {len(assignment.questions) - 4} more")
        return "\n".join(f"> {ln}" for ln in lines)
    text = re.sub(r"\s+", " ", assignment.description or "").strip()
    if not text:
        return ""
    return "> " + (text[:limit].rstrip() + "…" if len(text) > limit else text)


def _needs_deadline(assignment: Assignment) -> bool:
    return assignment.deadline_at is None or bool(assignment.deadline_clarification_needed)


def _needs_course(assignment: Assignment) -> bool:
    return (assignment.course_code or "").strip().upper() in _UNKNOWN_COURSES


needs_course = _needs_course


def course_question(hint: Optional[dict]) -> str:
    """One line on a card whose course is not certain: the best guess and how sure Chirp is, or just the question."""
    if hint and hint.get("code"):
        return f"❓ *Course:* probably {hint['code']} ({hint['percent']}% sure). Reply with the right code if not."
    return "❓ *Course:* not stated. Reply with the code, e.g. `CSC 301`."


def deadline_hint() -> str:
    return "Reply with the deadline, e.g. `today 5pm`, `tomorrow`, `friday` or `20 Dec`."


def review_card(
    assignment: Assignment,
    deadlines: DeadlineService,
    number: Optional[str],
    submitter: Optional[str] = None,
    attachments: Optional[int] = None,
    course_hint: Optional[dict] = None,
) -> str:
    """The one message an admin gets for a new assignment (text-only, with wa.me links as fallback)."""
    lines: List[str] = [f"📥 *New assignment* · {_headline(assignment)}"]
    if submitter:
        lines.append(f"👤 From {submitter}")
    if _needs_course(assignment):
        lines.append(course_question(course_hint))
    if _needs_deadline(assignment):
        lines.append("❓ *Due:* not stated")
    else:
        lines.append(f"📅 *Due:* {deadlines.format_deadline_friendly(assignment.deadline_at)}")
    count = len(assignment.attachments or []) if attachments is None else attachments
    if count:
        lines.append(f"📎 {count} file{'s' if count != 1 else ''}")
    snippet = _snippet(assignment)
    if snippet:
        lines += ["", snippet]
    lines.append("")
    if _needs_deadline(assignment):
        lines.append(f"{deadline_hint()}\nNo reminder is set until a deadline is confirmed.")
    else:
        lines.append("⏰ Reminder is prepared. It only goes out once you approve.")
    lines.append("")
    if number:
        lines.append(f"✅ Approve: {link(number, f'/approve {assignment.short_code}')}")
        lines.append(f"❌ Reject: {link(number, f'/reject {assignment.short_code}')}")
        lines.append("_or reply *yes* / *no* to this message_")
    else:
        lines.append("Reply *yes* to publish or *no* to reject.")
    lines.append(f"Ref: `{assignment.short_code}`")
    return "\n".join(lines)


def review_card_buttons(assignment: Assignment) -> list[dict[str, str]]:
    """Interactive reply buttons for a review card. Tapping sends the button id as a message."""
    code = assignment.short_code
    return [
        {"id": f"/approve {code}", "text": "✅ Approve"},
        {"id": f"/reject {code}", "text": "❌ Reject"},
        {"id": f"/edit {code}", "text": "✏️ Edit"},
    ]


def ask_deadline(assignment: Assignment) -> str:
    """To the admin who just sent an assignment without a clear deadline: one question, nothing else."""
    snippet = _snippet(assignment, limit=160)
    return "\n".join(
        [f"📝 *Saved* · {_headline(assignment)}", ""]
        + ([snippet, ""] if snippet else [])
        + [
            "❓ *When is it due?*",
            deadline_hint(),
            "",
            "I'll publish it to the class and set the reminder as soon as I know.",
            f"Ref: `{assignment.short_code}`",
        ]
    )


def published(assignment: Assignment, deadlines: DeadlineService, reminder_note: Optional[str] = None) -> str:
    lines = [
        f"✅ *Published* · {_headline(assignment)}",
        f"📅 Due {deadlines.format_deadline_friendly(assignment.deadline_at)}"
        if assignment.deadline_at else "📅 No deadline set",
    ]
    if reminder_note:
        lines.append(reminder_note)
    lines += ["", f"Ref: `{assignment.short_code}` · change it with `/edit {assignment.short_code} deadline=…`"]
    return "\n".join(lines)


def queued(assignment: Assignment) -> str:
    return f"✅ *Approved* · {_headline(assignment)}\nIt's queued and will reach the class group shortly.\nRef: `{assignment.short_code}`"


def held(assignment: Assignment) -> str:
    return f"✅ *Approved* · {_headline(assignment)}\nThe class group is paused for maintenance. It will be posted when the pause is lifted.\nRef: `{assignment.short_code}`"


def rejected(assignment: Assignment) -> str:
    return f"❌ *Rejected* · {_headline(assignment)}\nNothing was sent to the class.\nRef: `{assignment.short_code}`"


def deadline_set(assignment: Assignment, deadlines: DeadlineService, next_step: str) -> str:
    return (
        f"📅 *Deadline set* · {_headline(assignment)}\n"
        f"Due {deadlines.format_deadline_friendly(assignment.deadline_at)}\n\n{next_step}\nRef: `{assignment.short_code}`"
    )


def follow_up_added(assignment: Assignment) -> str:
    return f"➕ Added to {_headline(assignment)}\nRef: `{assignment.short_code}`"


def student_receipt(assignment: Assignment) -> str:
    return (
        f"📥 *Got it* · {course_name(assignment)}\n"
        "Thanks for sharing. A class admin will check it before it goes to the group."
    )


def pending_list(
    assignments: Iterable[Assignment],
    deadlines: DeadlineService,
    number: Optional[str],
) -> str:
    items = list(assignments)
    if not items:
        return "✅ *All clear.* Nothing is waiting for approval."
    out = [f"📋 *Waiting for approval* ({len(items)})"]
    for i, a in enumerate(items, 1):
        due = "❓ due date needed" if _needs_deadline(a) else f"📅 {deadlines.format_deadline_friendly(a.deadline_at)}"
        out.append("")
        out.append(f"*{i}.* {_headline(a)}")
        out.append(f"{due} · `{a.short_code}`")
        if number:
            out.append(f"✅ {link(number, f'/approve {a.short_code}')}\n❌ {link(number, f'/reject {a.short_code}')}")
    if not number:
        out += ["", "_Use `/approve CODE` or `/reject CODE`._"]
    return "\n".join(out)


def upcoming_list(assignments: Iterable[Assignment], deadlines: DeadlineService) -> str:
    items = list(assignments)
    if not items:
        return "📚 *Nothing coming up.* No active assignments."
    out = [f"📚 *Coming up* ({len(items)})"]
    for a in items:
        out += ["", f"{_headline(a)}", f"📅 {deadlines.format_deadline_friendly(a.deadline_at)} · `{a.short_code}`"]
    return "\n".join(out)


def admin_help() -> str:
    return (
        "🛠️ *Chirp admin*\n\n"
        "Just send or forward an assignment (text, photo or file). I'll handle the rest and ask if I'm unsure about the deadline.\n\n"
        "💬 *Quick replies*\n"
        "• *yes* / *no*: approve or reject\n"
        "• *yes all* / *reject all*: approve every ready card, or clear them all\n"
        "• a date such as `friday 5pm`: set a missing deadline\n\n"
        "⌨️ *Commands*\n"
        "• `/pending`: waiting for approval\n"
        "• `/upcoming`: what's coming up\n"
        "• `/approve ID` · `/reject ID [reason]` · `/reject all`\n"
        "• `/edit ID title=… deadline=…`\n"
        "• `/cancel ID [reason]`"
    )


def greeting(number: Optional[str], is_super_admin: bool) -> str:
    role = "Chirp admin" if is_super_admin else "class admin"
    lines = [
        f"👋 Hi! You're recognised as a {role}.",
        "",
        "Send me an assignment (text, photo or file). I'll save it, share it with the class and remind them the day before.",
    ]
    if number:
        lines += ["", f"📋 Pending: {link(number, '/pending')}", f"🛠️ Help: {link(number, '/help')}"]
    return "\n".join(lines)


def not_an_assignment() -> str:
    return ("🤔 I didn't spot an assignment in that. Send it as text, a photo or a file, or type `/help`.\n"
            "To change a card, reply to it with a deadline, `rename it to …`, `yes` or `no`.")


def admin_edit_help() -> str:
    return ("🤔 I'm not sure what to change. Reply to a card with a deadline (`friday 5pm`), "
            "`rename it to …`, `course CSC 301`, `yes` or `no`.")


def edited(assignment: Assignment, what: str, deadlines: DeadlineService) -> str:
    due = "not set" if _needs_deadline(assignment) else deadlines.format_deadline_friendly(assignment.deadline_at)
    return (f"✏️ {what}\n*{course_name(assignment)}* · {assignment.title}\n📅 Due: {due}\n"
            f"Reply *yes* to publish it, or *no* to reject.\nRef: `{assignment.short_code}`")


def already_saved(assignment: Assignment) -> str:
    waiting = assignment.status == AssignmentStatus.PENDING_REVIEW
    state = "It is waiting for approval: reply *yes* or *no* to this message." if waiting else "It was already approved."
    return f"📌 I already have this one.\n*{course_name(assignment)}* · {assignment.title}\n{state}\nRef: `{assignment.short_code}`"


def which_class(matches: list, can_edit: bool) -> str:
    """The same course runs in more than one class, so a private message about it could mean either. Nothing is changed."""
    course = course_name(matches[0])
    if not can_edit:
        return f"🤔 More than one of your classes has *{course}* work. Please say it in the class group it is about."
    rows = [f"• `{a.short_code}` {(a.title or '')[:40]}" for a in matches[:5]]
    return (f"🤔 More than one class has *{course}* work, so I changed nothing. Which one?\n" + "\n".join(rows)
            + "\n\nChange it with `/edit CODE deadline=YYYY-MM-DD` or `/cancel CODE`, or say it in that class group.")


def pick_one(pending: list, limit: int = 5) -> str:
    rows = [f"• `{a.short_code}` {course_name(a)} · {(a.title or '')[:40]}" for a in pending[:limit]]
    more = f"\n…and {len(pending) - limit} more (`/pending`)" if len(pending) > limit else ""
    return (f"You have {len(pending)} assignments waiting, so I need to know which one.\n" + "\n".join(rows) + more +
            "\nReply directly to its card, or send e.g. `yes KYIKS4`.")


def bulk_rejected(count: int) -> str:
    if count == 0:
        return "✅ *All clear.* Nothing was waiting for approval."
    return f"❌ *Rejected {count}* waiting assignment{'s' if count != 1 else ''}. Nothing was sent to the class."


def bulk_approved(published: int, left: int) -> str:
    if published == 0 and left == 0:
        return "✅ *All clear.* Nothing is waiting for approval."
    line = f"✅ *Published {published}* ready assignment{'s' if published != 1 else ''}." if published else "Nothing was ready to publish."
    if left:
        line += f"\n⏳ {left} still need a course or a deadline: `/pending`."
    return line


def expired_summary(assignments: list, hours: float) -> str:
    rows = [f"• {course_name(a)} · {(a.title or '')[:40]}" for a in assignments[:8]]
    more = f"\n…and {len(assignments) - 8} more" if len(assignments) > 8 else ""
    return (f"🧹 *Cleared {len(assignments)} old card{'s' if len(assignments) != 1 else ''}* nobody reviewed within {hours:g}h.\n"
            + "\n".join(rows) + more + "\nNothing was sent to the class. Send it again if one was real.")


def ask_course(assignment: Assignment, hint: Optional[dict], known: Optional[List[str]] = None, needs_deadline: bool = False) -> str:
    """To the admin who just sent an assignment Chirp cannot place: one question, with the likeliest answers."""
    snippet = _snippet(assignment, limit=160)
    options = []
    if hint and hint.get("code"):
        options.append(hint["code"])
        options += [c for c, _ in (hint.get("alternatives") or [])]
    options += [c for c in (known or []) if c not in options]
    lines = [f"📝 *Saved* · {_headline(assignment)}", ""] + ([snippet, ""] if snippet else [])
    if hint and hint.get("code"):
        lines.append(f"❓ *Which course?* It looks like {hint['code']} ({hint['percent']}% sure), but I won't guess.")
    else:
        lines.append("❓ *Which course is this for?*")
    if options:
        lines.append("Reply with the code: " + " · ".join(f"`{c}`" for c in options[:5]))
    else:
        lines.append("Reply with the code, e.g. `CSC 301`.")
    if needs_deadline:
        lines.append("I'll ask for the deadline next.")
    lines += ["", f"Ref: `{assignment.short_code}`"]
    return "\n".join(lines)


def split_summary(rows: list, deadlines: DeadlineService) -> str:
    """One message for a submission that covered several courses: what became of each piece. rows = (assignment, state)."""
    out = [f"✂️ *That covered {len(rows)} courses*, so I saved {len(rows)} assignments:"]
    todo = False
    for a, state in rows:
        due = "due date needed" if _needs_deadline(a) else deadlines.format_deadline_friendly(a.deadline_at)
        icon = {"published": "✅", "waiting": "⏳"}.get(state, "❓")
        out.append(f"{icon} *{course_name(a)}* · {due} · `{a.short_code}`")
        todo = todo or state == "needs_deadline"
    if todo:
        out += ["", "Reply with a deadline and the code, e.g. `friday 5pm " + next(a.short_code for a, st in rows if st == "needs_deadline") + "`."]
    if any(st == "waiting" for _, st in rows):
        out += ["", "Reply *yes all* to approve every one that's ready."]
    return "\n".join(out)


def split_receipt(count: int) -> str:
    return f"📥 *Got it* · {count} courses in that message\nA class admin will check each one before it goes to the group."
