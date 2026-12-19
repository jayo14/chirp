"""SQLite ignores VARCHAR lengths, so only a comparison with the migrated schema catches a column Postgres would reject."""
import os
import subprocess
import sys

from sqlalchemy import Enum, create_engine, inspect

from backend.app.core.database import Base
import backend.app.models  # noqa: F401  (registers every table)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_every_enum_name_fits_its_migrated_column(tmp_path):
    db = tmp_path / "migrated.db"
    url = f"sqlite+aiosqlite:///{db}"
    env = {**os.environ, "DATABASE_URL": url, "DATABASE_MIGRATION_URL": url}
    subprocess.run([sys.executable, "-m", "alembic", "-c", "backend/alembic.ini", "upgrade", "head"],
                   cwd=ROOT, env=env, check=True, capture_output=True)
    engine = create_engine(f"sqlite:///{db}")
    inspector = inspect(engine)
    too_narrow = []
    for table in Base.metadata.sorted_tables:
        widths = {c["name"]: getattr(c["type"], "length", None) for c in inspector.get_columns(table.name)}
        for column in table.columns:
            if isinstance(column.type, Enum) and widths[column.name] is not None:
                longest = max(len(name) for name in column.type.enums)
                if longest > widths[column.name]:
                    too_narrow.append(f"{table.name}.{column.name}: {widths[column.name]} < {longest}")
    engine.dispose()
    assert not too_narrow
