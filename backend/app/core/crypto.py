import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from backend.app.core.config import settings


def _fernet() -> Fernet:
    digest = hashlib.sha256(("chirp-secrets:" + settings.BACKEND_SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("Stored secret cannot be decrypted; BACKEND_SECRET_KEY may have changed") from exc


def key_hint(value: str) -> str:
    return "…" + value[-4:] if len(value) >= 8 else "…"
