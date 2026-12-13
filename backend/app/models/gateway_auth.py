from sqlalchemy import Column, String, Text

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin


class GatewayAuthFile(Base, TimestampMixin):
    """Encrypted mirror of the WhatsApp gateway's login files, so the VM can be rebuilt without re-scanning the QR code."""

    __tablename__ = "gateway_auth_files"

    name = Column(String(255), primary_key=True)
    value = Column(Text, nullable=False)  # Fernet-encrypted file contents
