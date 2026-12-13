from sqlalchemy import Column, DateTime, Integer, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class ClassSignup(Base, UUIDMixin, TimestampMixin):
    """A course rep's request to add Chirp to their class group (the public 'Get Chirp for my class' flow)."""

    __tablename__ = "class_signups"

    rep_name = Column(String(120), nullable=False)
    rep_phone = Column(String(20), nullable=False, index=True)  # digits, international format
    rep_email = Column(String(254), nullable=True)
    school = Column(String(160), nullable=False)
    class_name = Column(String(160), nullable=False)
    class_size = Column(Integer, nullable=True)

    status = Column(String(12), nullable=False, default="pending", index=True)  # pending | linked | expired
    link_code = Column(String(16), nullable=False, unique=True)  # sent by the rep in their group to link it
    code_expires_at = Column(DateTime(timezone=True), nullable=False)
    status_token_hash = Column(String(64), nullable=False)  # lets the sign-up page poll its own status only
    ip_hash = Column(String(64), nullable=True, index=True)  # abuse limiting; the address itself is not stored

    group_jid = Column(String(64), nullable=True)
    linked_at = Column(DateTime(timezone=True), nullable=True)
    trial_ends_at = Column(DateTime(timezone=True), nullable=True)
    resource_id = Column(String(36), nullable=True)  # the "classes" record created on link
    subscription_id = Column(String(36), nullable=True)
