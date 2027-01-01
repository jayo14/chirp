"""Self-serve onboarding: a course rep signs up, adds the bot to their group and links it with a one-time code."""
import hashlib
import re
import secrets
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.admin_resource import AdminResource
from backend.app.models.base import utc_now
from backend.app.models.business import Subscription
from backend.app.models.class_signup import ClassSignup

CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no look-alikes (0/O, 1/I/L)
CODE_TTL = timedelta(days=7)
MAX_SIGNUPS_PER_IP_PER_HOUR = 5
MAX_OPEN_SIGNUPS_PER_PHONE = 3
# The per-connection limit trusts an address the caller can invent, and every sign-up messages the admins on WhatsApp.
MAX_SIGNUPS_PER_HOUR = 30
LINK_PATTERN = re.compile(r"^\s*/?link\s+(CHIRP-[A-Z0-9]{6})\s*$", re.IGNORECASE)


class SignupError(ValueError):
    """A problem the person signing up can fix; the message is safe to show."""


def _sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _one_line(value: str) -> str:
    """Public input ends up in admin chats: no line breaks or invisible characters to fake extra lines with."""
    return " ".join("".join(c if c.isprintable() else " " for c in value).split())


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("0") and len(digits) == 11:  # Nigerian local format 080...
        digits = "234" + digits[1:]
    if not 10 <= len(digits) <= 15:
        raise SignupError("Enter a valid WhatsApp number, e.g. 0803 123 4567 or +234 803 123 4567")
    return digits


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=utc_now().tzinfo)


async def create_signup(
    db: AsyncSession, *, rep_name: str, whatsapp_number: str, email: Optional[str], school: str,
    class_name: str, class_size: Optional[int], client_ip: Optional[str],
) -> tuple[ClassSignup, str]:
    """Returns the signup and the raw status token (shown once, only its hash is stored)."""
    phone = normalize_phone(whatsapp_number)
    ip_hash = _sha(f"ip:{client_ip}") if client_ip else None
    now = utc_now()
    total = (await db.execute(select(func.count()).select_from(ClassSignup).where(
        ClassSignup.created_at > now - timedelta(hours=1)))).scalar_one()
    if total >= MAX_SIGNUPS_PER_HOUR:
        raise SignupError("Chirp is getting a lot of sign-ups right now. Please try again in an hour.")
    if ip_hash:
        recent = (await db.execute(select(func.count()).select_from(ClassSignup).where(
            ClassSignup.ip_hash == ip_hash, ClassSignup.created_at > now - timedelta(hours=1)))).scalar_one()
        if recent >= MAX_SIGNUPS_PER_IP_PER_HOUR:
            raise SignupError("Too many sign-ups from this connection. Please try again later.")
    open_count = (await db.execute(select(func.count()).select_from(ClassSignup).where(
        ClassSignup.rep_phone == phone, ClassSignup.status == "pending", ClassSignup.code_expires_at > now))).scalar_one()
    if open_count >= MAX_OPEN_SIGNUPS_PER_PHONE:
        raise SignupError("This number already has pending sign-ups. Finish linking one, or wait for it to expire.")

    for _ in range(5):
        code = "CHIRP-" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        if (await db.execute(select(ClassSignup.id).where(ClassSignup.link_code == code))).first() is None:
            break
    else:  # pragma: no cover - 31^6 codes make this effectively unreachable
        raise SignupError("Could not create a link code. Please try again.")
    token = secrets.token_urlsafe(24)
    signup = ClassSignup(
        rep_name=_one_line(rep_name), rep_phone=phone, rep_email=(email or "").strip().lower() or None, school=_one_line(school),
        class_name=_one_line(class_name), class_size=class_size, link_code=code, code_expires_at=now + CODE_TTL,
        status_token_hash=_sha(token), ip_hash=ip_hash,
    )
    db.add(signup)
    await db.flush()
    return signup, token


async def get_for_status(db: AsyncSession, signup_id: str, token: str) -> Optional[ClassSignup]:
    signup = await db.get(ClassSignup, signup_id)
    if signup is None or not secrets.compare_digest(signup.status_token_hash, _sha(token or "")):
        return None
    return signup


def effective_status(signup: ClassSignup) -> str:
    if signup.status == "pending" and _aware(signup.code_expires_at) <= utc_now():
        return "expired"
    return signup.status


def match_link_code(text: str) -> Optional[str]:
    m = LINK_PATTERN.match(text or "")
    return m.group(1).upper() if m else None


async def link_group(
    db: AsyncSession, code: str, group_jid: str, linked_by: Optional[str] = None,
) -> tuple[Optional[ClassSignup], str]:
    """Attach a WhatsApp group to a signup. Returns (signup or None, message to post in the group).

    linked_by is the group admin who sent the code. They review the class's assignments; anyone may have filled in the form.
    """
    signup = (await db.execute(select(ClassSignup).where(ClassSignup.link_code == code))).scalars().first()
    if signup is None:
        return None, "That link code isn't valid. Check it on the Chirp sign-up page."
    if signup.status == "linked":
        same = signup.group_jid == group_jid
        return (signup if same else None), ("This group is already linked to Chirp." if same else "That link code has already been used.")
    if effective_status(signup) == "expired":
        return None, "That link code has expired. Start again at the Chirp sign-up page for a new one."
    taken = (await db.execute(select(AdminResource.id).where(
        AdminResource.kind == "classes", AdminResource.status == "active", AdminResource.data["group_jid"].as_string() == group_jid))).first()
    if taken is not None:
        return None, "This group is already linked to Chirp."

    now = utc_now()
    trial_end = now + timedelta(days=settings.TRIAL_DAYS)
    resource = AdminResource(kind="classes", name=signup.class_name, status="active", data={
        "course_code": f"CLASS-{code[-6:]}", "group_jid": group_jid, "school": signup.school,
        "rep_name": signup.rep_name, "rep_phone": signup.rep_phone, "signup_id": signup.id,
        "reviewer_jid": linked_by or signup.rep_phone,
    })
    subscription = Subscription(customer=f"{signup.class_name} ({signup.school})", plan="Class trial", amount_minor=0,
                                interval="monthly", current_period_end=trial_end)
    db.add_all([resource, subscription])
    await db.flush()
    signup.status, signup.group_jid, signup.linked_at, signup.trial_ends_at = "linked", group_jid, now, trial_end
    signup.resource_id, signup.subscription_id = resource.id, subscription.id
    return signup, (
        f"✅ Chirp is now linked to {signup.class_name}.\n\n"
        f"Post assignments here as usual. The admin who linked this group gets each one in a private chat and replies yes or no. "
        f"Approved ones are shared here, with reminders before each deadline. Your free trial runs until {trial_end.strftime('%d %b %Y')}."
    )
