from sqlalchemy import Column, Integer, String, BigInteger, Text

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class PrintRequest(Base, UUIDMixin, TimestampMixin):
    """A student's finished document, sent to Chirp to be printed and handed over by a partner."""

    __tablename__ = "print_requests"

    code = Column(String(8), nullable=False, unique=True, index=True)
    student = Column(String(128), nullable=False, index=True)  # normalised number
    chat_jid = Column(String(128), nullable=False)
    file_name = Column(String(255), nullable=False)
    mime_type = Column(String(100), nullable=True)
    storage_path = Column(String(500), nullable=False)
    pages = Column(Integer, nullable=True)  # known for PDFs only
    copies = Column(Integer, nullable=False, default=1)
    price_minor = Column(BigInteger, nullable=False, default=0)
    # quoted -> paid -> printing -> ready -> delivered, or cancelled (refunded)
    status = Column(String(12), nullable=False, default="quoted", index=True)
    note = Column(Text, nullable=True)
