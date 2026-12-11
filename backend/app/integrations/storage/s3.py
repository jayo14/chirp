import asyncio
import logging
import os
import re
import uuid
from typing import Optional, Tuple

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from backend.app.core.config import settings
from backend.app.integrations.storage.base import StorageProvider

logger = logging.getLogger(__name__)


class S3StorageProvider(StorageProvider):
    """S3-compatible object storage provider (Supabase Storage S3, AWS S3, R2, ...)."""

    def __init__(
        self,
        endpoint_url: Optional[str] = None,
        region_name: Optional[str] = None,
        bucket: Optional[str] = None,
        access_key_id: Optional[str] = None,
        secret_access_key: Optional[str] = None,
        public_base_url: Optional[str] = None,
    ):
        self.endpoint_url = (endpoint_url or settings.S3_ENDPOINT_URL or "").rstrip("/")
        self.region_name = region_name or settings.S3_REGION or "us-east-1"
        self.bucket = bucket or settings.S3_BUCKET or ""
        self.access_key_id = access_key_id or settings.S3_ACCESS_KEY_ID or ""
        self.secret_access_key = secret_access_key or settings.S3_SECRET_ACCESS_KEY or ""
        self.public_base_url = (public_base_url or settings.S3_PUBLIC_BASE_URL or "").rstrip("/")

        if not all([self.endpoint_url, self.bucket, self.access_key_id, self.secret_access_key]):
            raise ValueError("S3 storage requires S3_ENDPOINT_URL, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY")

        self.client = boto3.client(
            "s3",
            endpoint_url=self.endpoint_url,
            region_name=self.region_name,
            aws_access_key_id=self.access_key_id,
            aws_secret_access_key=self.secret_access_key,
            config=Config(s3={"addressing_style": "path"}),
        )

    def _sanitize_filename(self, file_name: str) -> str:
        base = os.path.basename(file_name)
        cleaned = re.sub(r"[^\w\.-]", "_", base).lstrip(".")
        if not cleaned or cleaned.replace(".", "") == "":
            cleaned = "attachment.bin"
        return cleaned

    def _build_public_url(self, key: str) -> str:
        if self.public_base_url:
            return f"{self.public_base_url}/{key}"
        if settings.S3_PUBLIC_READ:
            return f"{self.endpoint_url}/{self.bucket}/{key}"
        # Private bucket: no fetchable URL. Files are read back through read_file / the download API.
        return f"s3://{self.bucket}/{key}"

    async def save_file(
        self,
        file_bytes: bytes,
        file_name: str,
        mime_type: str,
    ) -> Tuple[str, str]:
        safe_name = self._sanitize_filename(file_name)
        key = f"{uuid.uuid4().hex[:12]}_{safe_name}"

        put_args = dict(Bucket=self.bucket, Key=key, Body=file_bytes, ContentType=mime_type)
        if settings.S3_PUBLIC_READ:
            put_args["ACL"] = "public-read"  # not supported by every provider (e.g. Supabase Storage)
        await asyncio.to_thread(self.client.put_object, **put_args)

        public_url = self._build_public_url(key)
        return public_url, key

    async def read_file(self, storage_path: str) -> Optional[bytes]:
        try:
            response = await asyncio.to_thread(
                self.client.get_object,
                Bucket=self.bucket,
                Key=storage_path,
            )
            return await asyncio.to_thread(response["Body"].read)
        except ClientError as e:
            code = e.response.get("Error", {}).get("Code")
            if code in ("NoSuchKey", "404"):
                return None
            logger.error(f"S3 error reading '{storage_path}': {e}")
            raise
