from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import select

from app.core.config import settings
from app.core.deps import DB, CurrentUser, ReqCtx
from app.core.errors import Conflict, Forbidden, Unauthorized
from app.core.security import (
    hash_password,
    issue_tokens,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_password,
)
from app.models import Role, User
from app.schemas.user import LoginIn, RefreshIn, SignupIn, TokenPair, UserOut
from app.services.audit import record_audit

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenPair)
async def login(data: LoginIn, db: DB, ctx: ReqCtx) -> TokenPair:
    user = (await db.execute(select(User).where(User.email == data.email))).scalar_one_or_none()
    valid, new_hash = verify_password(data.password, user.password_hash if user else None)
    if user is None or not valid or not user.is_active:
        record_audit(
            db,
            actor=user,
            action="auth.login_failed",
            entity_type="user",
            entity_id=user.id if user else None,
            meta={"email": data.email},
            ctx=ctx,
        )
        await db.commit()
        raise Unauthorized("Invalid email or password", code="invalid_credentials")
    if new_hash:
        user.password_hash = new_hash
    tokens, _ = await issue_tokens(db, user, user_agent=ctx.user_agent, ip_address=ctx.ip_address)
    record_audit(db, actor=user, action="auth.login", entity_type="user", entity_id=user.id, ctx=ctx)
    await db.commit()
    return TokenPair(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        expires_in=tokens.expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
async def register(data: SignupIn, db: DB, ctx: ReqCtx) -> TokenPair:
    """Public sign-up. Always creates an AUTHOR; elevated roles are granted by admins only."""
    if not settings.ALLOW_SIGNUP:
        raise Forbidden("Sign-ups are currently closed", code="signup_disabled")
    if (await db.execute(select(User.id).where(User.email == data.email))).first():
        raise Conflict("An account with this email already exists", details={"field": "email"})
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        display_name=data.display_name,
        role=Role.AUTHOR,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    tokens, _ = await issue_tokens(db, user, user_agent=ctx.user_agent, ip_address=ctx.ip_address)
    record_audit(db, actor=user, action="auth.register", entity_type="user", entity_id=user.id, ctx=ctx)
    await db.commit()
    return TokenPair(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        expires_in=tokens.expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/refresh", response_model=TokenPair)
async def refresh(data: RefreshIn, db: DB, ctx: ReqCtx) -> TokenPair:
    tokens, user = await rotate_refresh_token(
        db, data.refresh_token, user_agent=ctx.user_agent, ip_address=ctx.ip_address
    )
    await db.commit()
    return TokenPair(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        expires_in=tokens.expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(data: RefreshIn, db: DB, ctx: ReqCtx) -> Response:
    record = await revoke_refresh_token(db, data.refresh_token)
    if record is not None:
        record_audit(db, actor=None, action="auth.logout", entity_type="user", entity_id=record.user_id, ctx=ctx)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)
