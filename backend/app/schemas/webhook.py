from typing import Optional
from pydantic import BaseModel, Field


class QuotedMessageInfo(BaseModel):
    messageId: str
    senderJid: str
    text: Optional[str] = None


class IncomingMediaInfo(BaseModel):
    fileName: Optional[str] = None
    mimeType: str
    fileSize: Optional[int] = None
    dataBase64: str = Field(max_length=40_000_000)
    caption: Optional[str] = None


class IncomingWhatsAppWebhook(BaseModel):
    messageId: str = Field(max_length=128)
    chatJid: str = Field(max_length=128)
    senderJid: str = Field(max_length=128)
    senderName: Optional[str] = Field(None, max_length=255)
    isGroup: bool
    isForwarded: bool = False
    timestamp: int
    text: Optional[str] = Field(None, max_length=20_000)
    caption: Optional[str] = Field(None, max_length=20_000)
    quotedMessage: Optional[QuotedMessageInfo] = None
    media: Optional[IncomingMediaInfo] = None

    @property
    def full_text(self) -> str:
        parts = []
        if self.text:
            parts.append(self.text)
        if self.caption and self.caption != self.text:
            parts.append(self.caption)
        return "\n".join(parts).strip()
