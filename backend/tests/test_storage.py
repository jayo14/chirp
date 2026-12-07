import os
import pytest
from backend.app.integrations.storage.local import LocalStorageProvider


@pytest.mark.asyncio
async def test_save_normal_file(tmp_path):
    storage = LocalStorageProvider(base_dir=str(tmp_path))
    content = b"sample assignment text"
    url, path = await storage.save_file(content, "assignment1.pdf", "application/pdf")

    assert os.path.exists(path)
    assert path.startswith(str(tmp_path))
    assert url.startswith("file://")
    read_back = await storage.read_file(path)
    assert read_back == content


@pytest.mark.asyncio
async def test_prevent_directory_traversal_on_save(tmp_path):
    storage = LocalStorageProvider(base_dir=str(tmp_path))
    content = b"malicious content"

    # Filename trying to escape up to parent directory
    url, path = await storage.save_file(content, "../../../../etc/passwd", "text/plain")

    # Path must remain strictly within tmp_path
    assert os.path.exists(path)
    assert os.path.commonpath([str(tmp_path), os.path.abspath(path)]) == str(tmp_path)
    # The file name must have been sanitized
    assert "passwd" in os.path.basename(path)
    assert not os.path.exists("/etc/passwd.test")


@pytest.mark.asyncio
async def test_prevent_directory_traversal_on_read(tmp_path):
    storage = LocalStorageProvider(base_dir=str(tmp_path))

    with pytest.raises(ValueError, match="Path traversal attempt detected"):
        await storage.read_file("../../../etc/shadow")


@pytest.mark.asyncio
async def test_sanitize_empty_or_dangerous_names(tmp_path):
    storage = LocalStorageProvider(base_dir=str(tmp_path))
    url, path = await storage.save_file(b"test", "....", "text/plain")

    assert os.path.exists(path)
    assert "attachment.bin" in os.path.basename(path)


@pytest.mark.asyncio
async def test_s3_storage_provider_save_and_read(monkeypatch):
    from unittest.mock import MagicMock
    from backend.app.integrations.storage.s3 import S3StorageProvider

    mock_client = MagicMock()
    mock_body = MagicMock()
    mock_body.read.return_value = b"pdf-bytes"
    mock_client.get_object.return_value = {"Body": mock_body}
    monkeypatch.setattr("backend.app.integrations.storage.s3.boto3.client", lambda *a, **kw: mock_client)

    storage = S3StorageProvider(
        endpoint_url="https://s3.example.com",
        region_name="los1",
        bucket="my-bucket",
        access_key_id="key123",
        secret_access_key="secret123",
    )

    url, key = await storage.save_file(b"pdf-bytes", "../../notes.pdf", "application/pdf")
    assert key.endswith("_notes.pdf")
    assert url == f"https://s3.example.com/my-bucket/{key}"
    mock_client.put_object.assert_called_once()
    put_kwargs = mock_client.put_object.call_args.kwargs
    assert put_kwargs["Bucket"] == "my-bucket"
    assert put_kwargs["ACL"] == "public-read"
    assert put_kwargs["ContentType"] == "application/pdf"

    read_back = await storage.read_file(key)
    assert read_back == b"pdf-bytes"


def test_storage_factory_selects_s3(monkeypatch):
    from unittest.mock import MagicMock
    from backend.app.core.config import settings
    from backend.app.integrations.storage.factory import get_storage_provider
    from backend.app.integrations.storage.s3 import S3StorageProvider

    monkeypatch.setattr("backend.app.integrations.storage.s3.boto3.client", lambda *a, **kw: MagicMock())
    monkeypatch.setattr(settings, "STORAGE_PROVIDER", "s3")
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "https://s3.example.com")
    monkeypatch.setattr(settings, "S3_BUCKET", "my-bucket")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY_ID", "key123")
    monkeypatch.setattr(settings, "S3_SECRET_ACCESS_KEY", "secret123")

    provider = get_storage_provider()
    assert isinstance(provider, S3StorageProvider)
