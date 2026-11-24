from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import Unauthorized
from app.models import RefreshToken, Role, User

password_hasher = PasswordHash((Argon2Hasher(),))
# Used to equalise timing when a login email does not exist.
_DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(16))

TokenType = Literal["access", "preview"]


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> tuple[bool, str | None]:
    """Returns (valid, updated_hash). `updated_hash` is set when parameters changed and a rehash is due."""
    if password_hash is None:
        password_hasher.verify(password, _DUMMY_HASH)
        return False, None
    try:
        return password_hasher.verify_and_update(password, password_hash)
    except Exception:
        return False, None


# --------------------------------------------------------------------------------------------- JWT


def _encode(claims: dict[str, Any], expires_in: timedelta) -> tuple[str, datetime]:
    now = datetime.now(UTC)
    exp = now + expires_in
    payload = {**claims, "iat": now, "nbf": now, "exp": exp, "jti": uuid.uuid4().hex}
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM), exp


def decode_token(token: str, expected_type: TokenType) -> dict[str, Any]:
    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp", "iat", "sub", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise Unauthorized("Token expired", code="token_expired") from exc
    except jwt.PyJWTError as exc:
        raise Unauthorized("Invalid token") from exc
    if payload.get("type") != expected_type:
        raise Unauthorized("Invalid token type")
    return payload


def create_access_token(user: User) -> str:
    token, _ = _encode(
        {"sub": str(user.id), "role": user.role.value, "type": "access"},
        timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return token


def create_preview_token(post_id: uuid.UUID) -> tuple[str, datetime]:
    return _encode({"sub": str(post_id), "type": "preview"}, timedelta(hours=settings.PREVIEW_TOKEN_EXPIRE_HOURS))


# ---------------------------------------------------------------------------------- Refresh tokens


def _hash_refresh(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass(slots=True)
class IssuedTokens:
    access_token: str
    refresh_token: str
    expires_in: int


async def issue_tokens(
    db: AsyncSession,
    user: User,
    *,
    family_id: uuid.UUID | None = None,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[IssuedTokens, RefreshToken]:
    raw = secrets.token_urlsafe(48)
    record = RefreshToken(
        id=uuid.uuid4(),
        user_id=user.id,
        family_id=family_id or uuid.uuid4(),
        token_hash=_hash_refresh(raw),
        expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=ip_address,
    )
    db.add(record)
    tokens = IssuedTokens(
        access_token=create_access_token(user),
        refresh_token=raw,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    return tokens, record


async def revoke_family(db: AsyncSession, family_id: uuid.UUID) -> None:
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


async def rotate_refresh_token(
    db: AsyncSession, raw_token: str, *, user_agent: str | None = None, ip_address: str | None = None
) -> tuple[IssuedTokens, User]:
    """Exchange a refresh token for a new pair. Reusing a rotated/revoked token revokes its family."""
    record = (
        await db.execute(
            select(RefreshToken).where(RefreshToken.token_hash == _hash_refresh(raw_token)).with_for_update()
        )
    ).scalar_one_or_none()
    if record is None:
        raise Unauthorized("Invalid refresh token")

    if record.revoked_at is not None:
        # Possible token theft: someone is replaying an old token. Kill every session in the chain.
        await revoke_family(db, record.family_id)
        await db.commit()
        raise Unauthorized("Refresh token reuse detected", code="token_reused")

    if record.expires_at <= datetime.now(UTC):
        raise Unauthorized("Refresh token expired", code="token_expired")

    user = await db.get(User, record.user_id)
    if user is None or not user.is_active:
        await revoke_family(db, record.family_id)
        await db.commit()
        raise Unauthorized("Account disabled")

    tokens, new_record = await issue_tokens(
        db, user, family_id=record.family_id, user_agent=user_agent, ip_address=ip_address
    )
    await db.flush()
    record.revoked_at = datetime.now(UTC)
    record.replaced_by_id = new_record.id
    return tokens, user


async def revoke_refresh_token(db: AsyncSession, raw_token: str) -> RefreshToken | None:
    record = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == _hash_refresh(raw_token)))
    ).scalar_one_or_none()
    if record is not None:
        await revoke_family(db, record.family_id)
    return record


ROLE_RANK: dict[Role, int] = {Role.AUTHOR: 1, Role.EDITOR: 2, Role.ADMIN: 3}


def is_editor(user: User) -> bool:
    return ROLE_RANK[user.role] >= ROLE_RANK[Role.EDITOR]
