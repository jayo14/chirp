from sqlalchemy import Boolean, Column, DateTime, ForeignKey, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin, utc_now


class DashboardUser(Base, UUIDMixin, TimestampMixin):
    """Super-admin who signs in to the web dashboard (separate from WhatsApp administrators)."""

    __tablename__ = "dashboard_users"

    email = Column(String(254), nullable=False, unique=True, index=True)  # stored lower-case
    password_hash = Column(String(255), nullable=False)
    name = Column(String(255), nullable=True)
    role = Column(String(20), nullable=False, default="super_admin")
    is_active = Column(Boolean, nullable=False, default=True)
    last_login_at = Column(DateTime(timezone=True), nullable=True)


class DashboardSession(Base, UUIDMixin):
    """Server-side sign-in session. Only a SHA-256 hash of the cookie token is stored."""

    __tablename__ = "dashboard_sessions"

    token_hash = Column(String(64), nullable=False, unique=True, index=True)
    user_id = Column(String(36), ForeignKey("dashboard_users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
