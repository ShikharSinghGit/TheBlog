from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Any, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_DEFAULT_JWT_SECRET = "change-me-in-production-please-32+chars"  # noqa: S105


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    ENVIRONMENT: Literal["development", "test", "production"] = "development"
    PROJECT_NAME: str = "Blog API"
    LOG_LEVEL: str = "INFO"

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/blog"
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 5

    JWT_SECRET_KEY: str = Field(default=_DEFAULT_JWT_SECRET, min_length=32)
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    PREVIEW_TOKEN_EXPIRE_HOURS: int = 72

    CORS_ORIGINS: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    R2_ACCOUNT_ID: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = ""
    R2_PUBLIC_BASE_URL: str = ""
    MEDIA_MAX_BYTES: int = 5 * 1024 * 1024
    MEDIA_PRESIGN_EXPIRES_SECONDS: int = 300

    FRONTEND_REVALIDATE_URL: str = ""
    REVALIDATE_SECRET: str = ""
    CRON_SECRET: str = ""

    # Public self-serve registration. Always creates AUTHOR accounts (can draft, never publish).
    ALLOW_SIGNUP: bool = True

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _split_origins(cls, v: Any) -> Any:
        if isinstance(v, str):
            return [o.strip().rstrip("/") for o in v.split(",") if o.strip()]
        return v

    @field_validator("DATABASE_URL")
    @classmethod
    def _normalize_db_url(cls, v: str) -> str:
        return normalize_database_url(v)

    @model_validator(mode="after")
    def _production_guards(self) -> Settings:
        if self.ENVIRONMENT == "production":
            if self.JWT_SECRET_KEY == _DEFAULT_JWT_SECRET:
                raise ValueError("JWT_SECRET_KEY must be set in production")
            if not self.REVALIDATE_SECRET or len(self.REVALIDATE_SECRET) < 16:
                raise ValueError("REVALIDATE_SECRET (>=16 chars) must be set in production")
        return self

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def db_requires_ssl(self) -> bool:
        """Neon (and most hosted Postgres) require TLS; local dev usually doesn't."""
        host = urlsplit(self.DATABASE_URL).hostname or ""
        return host not in {"localhost", "127.0.0.1", "db", "postgres"}

    @property
    def db_uses_pgbouncer(self) -> bool:
        """Neon pooled endpoints contain '-pooler' and run PgBouncer in transaction mode."""
        return "-pooler" in (urlsplit(self.DATABASE_URL).hostname or "")

    @property
    def r2_configured(self) -> bool:
        return all(
            [
                self.R2_ACCOUNT_ID,
                self.R2_ACCESS_KEY_ID,
                self.R2_SECRET_ACCESS_KEY,
                self.R2_BUCKET_NAME,
                self.R2_PUBLIC_BASE_URL,
            ]
        )


def normalize_database_url(url: str) -> str:
    """Accept Neon-style `postgres://...?sslmode=require` URLs and convert them for asyncpg.

    asyncpg rejects libpq-only query params (`sslmode`, `channel_binding`); TLS is configured via
    `connect_args` in `app.core.db` instead.
    """
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    parts = urlsplit(url)
    query = [(k, v) for k, v in parse_qsl(parts.query) if k not in {"sslmode", "channel_binding"}]
    return urlunsplit(parts._replace(query=urlencode(query)))


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
