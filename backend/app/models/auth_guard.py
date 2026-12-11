from sqlalchemy import Column, DateTime, Integer, String

from backend.app.core.database import Base
from backend.app.models.base import utc_now


class LoginGuardEntry(Base):
    """Failed dashboard sign-in counter and lockout, keyed by client IP or email hash."""

    __tablename__ = "login_guard_entries"

    key = Column(String(128), primary_key=True)
    failures = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    last_attempt_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class RevokedSession(Base):
    """Dashboard sessions ended by sign-out, kept until their natural expiry."""

    __tablename__ = "revoked_sessions"

    session_id = Column(String(64), primary_key=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
