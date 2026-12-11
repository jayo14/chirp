from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import (
    create_async_engine,
    AsyncSession,
    async_sessionmaker,
)
from sqlalchemy.orm import declarative_base
from backend.app.core.config import settings
from backend.app.core.db_url import engine_kwargs, engine_url

Base = declarative_base()

# Engine configuration (SQLite for development; Postgres/Supabase, direct or pooled, for production)
engine = create_async_engine(
    engine_url(settings.DATABASE_URL),
    echo=False,
    future=True,
    **engine_kwargs(settings.DATABASE_URL, settings.DATABASE_SSL),
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
