import os
import re
from abc import ABC, abstractmethod
from typing import Tuple, Optional


def safe_filename(file_name: str) -> str:
    """A sender-chosen name reduced to one short path segment."""
    cleaned = re.sub(r"[^\w\.-]", "_", os.path.basename(file_name)).lstrip(".")
    if not cleaned.replace(".", ""):
        return "attachment.bin"
    stem, ext = os.path.splitext(cleaned)
    ext = ext[:16]
    # Bytes, not characters: file systems limit a name to 255 bytes.
    return stem.encode()[:120].decode(errors="ignore") + ext


class StorageProvider(ABC):
    @abstractmethod
    async def save_file(
        self,
        file_bytes: bytes,
        file_name: str,
        mime_type: str,
    ) -> Tuple[str, str]:
        """
        Saves the file to the underlying storage.
        Returns a tuple of (public_or_access_url, storage_path).
        """
        pass

    @abstractmethod
    async def read_file(self, storage_path: str) -> Optional[bytes]:
        """
        Reads and returns the raw file bytes for a given storage path.
        """
        pass
