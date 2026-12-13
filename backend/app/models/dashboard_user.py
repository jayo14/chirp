from sqlalchemy import Boolean, Column, DateTime, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class DashboardUser(Base, UUIDMixin, TimestampMixin):
    """Super-admin who signs in to the web dashboard (separate from WhatsApp administrators)."""

    __tablename__ = "dashboard_users"

    email = Column(String(254), nullable=False, unique=True, index=True)  # stored lower-case
    password_hash = Column(String(255), nullable=False)
    name = Column(String(255), nullable=True)
    role = Column(String(20), nullable=False, default="super_admin")
    is_active = Column(Boolean, nullable=False, default=True)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
