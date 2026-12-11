"""Database URL handling for local SQLite, plain Postgres and Supabase (direct or pooled)."""
import uuid
from typing import Any, Optional
from urllib.parse import urlsplit

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres", "db"}


def normalize_database_url(url: str) -> str:
    """Accept the URLs Supabase and other hosts hand out and return a SQLAlchemy async URL."""
    url = (url or "").strip()
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+asyncpg://" + url[len(prefix):]
    if url.startswith("sqlite:///") and "+aiosqlite" not in url.split(":", 1)[0]:
        return "sqlite+aiosqlite:///" + url[len("sqlite:///"):]
    return url


def is_postgres(url: str) -> bool:
    return url.startswith("postgresql")


def is_transaction_pooler(url: str) -> bool:
    """Supabase's pooled connection (port 6543) runs pgbouncer in transaction mode."""
    try:
        return urlsplit(url).port == 6543
    except ValueError:
        return False


def engine_kwargs(url: str, ssl: Optional[bool] = None) -> dict[str, Any]:
    """Engine options for the given URL (connect_args and pooling)."""
    if url.startswith("sqlite"):
        return {"connect_args": {"check_same_thread": False}}
    if not is_postgres(url):
        return {}
    host = (urlsplit(url).hostname or "").lower()
    connect_args: dict[str, Any] = {}
    use_ssl = ssl if ssl is not None else host not in LOCAL_HOSTS
    if use_ssl:
        connect_args["ssl"] = "require"
    kwargs: dict[str, Any] = {"connect_args": connect_args, "pool_pre_ping": True}
    if is_transaction_pooler(url):
        # pgbouncer (transaction mode) cannot hold prepared statements across connections.
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_name_func"] = lambda: f"__asyncpg_{uuid.uuid4()}__"
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 5
    return kwargs


def engine_url(url: str) -> str:
    """Add the SQLAlchemy-level setting pgbouncer transaction mode needs."""
    if is_postgres(url) and is_transaction_pooler(url) and "prepared_statement_cache_size" not in url:
        return url + ("&" if "?" in url else "?") + "prepared_statement_cache_size=0"
    return url
