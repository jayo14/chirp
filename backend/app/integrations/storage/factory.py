from backend.app.core.config import settings
from backend.app.integrations.storage.base import StorageProvider
from backend.app.integrations.storage.local import LocalStorageProvider
from backend.app.integrations.storage.supabase import SupabaseStorageProvider


def get_storage_provider() -> StorageProvider:
    provider = settings.STORAGE_PROVIDER.lower()
    if (
        provider == "s3"
        and settings.S3_ENDPOINT_URL
        and settings.S3_BUCKET
        and settings.S3_ACCESS_KEY_ID
        and settings.S3_SECRET_ACCESS_KEY
    ):
        # Imported only when used: boto3 costs memory that other storage choices never need.
        from backend.app.integrations.storage.s3 import S3StorageProvider

        return S3StorageProvider()
    if provider == "supabase" and settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY:
        return SupabaseStorageProvider()
    return LocalStorageProvider()
