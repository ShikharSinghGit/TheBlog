from __future__ import annotations

import ssl
from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, settings


def build_engine(cfg: Settings = settings) -> AsyncEngine:
    connect_args: dict[str, Any] = {}
    if cfg.db_requires_ssl:
        connect_args["ssl"] = ssl.create_default_context()
    if cfg.db_uses_pgbouncer:
        # PgBouncer transaction pooling cannot share prepared statements across server connections.
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0

    kwargs: dict[str, Any] = {"connect_args": connect_args, "pool_pre_ping": True}
    if cfg.db_uses_pgbouncer or cfg.ENVIRONMENT == "test":
        # Neon's pooler already pools; keeping our own pool would hold idle server connections open
        # (and prevent scale-to-zero). Tests use NullPool to avoid cross-event-loop connections.
        kwargs["poolclass"] = NullPool
    else:
        kwargs.update(pool_size=cfg.DB_POOL_SIZE, max_overflow=cfg.DB_MAX_OVERFLOW, pool_recycle=300)
    return create_async_engine(cfg.DATABASE_URL, **kwargs)


engine = build_engine()
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, autoflush=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
