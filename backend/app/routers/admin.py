from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status
from sqlalchemy import func, select, update

from app.core.deps import DB, AdminUser, ReqCtx
from app.core.errors import AppError, Conflict, NotFound
from app.core.security import hash_password
from app.models import AuditLog, RefreshToken, Role, User
from app.models.base import utcnow
from app.schemas.common import Page
from app.schemas.misc import AuditLogOut
from app.schemas.user import UserCreate, UserOut, UserUpdate
from app.services.audit import record_audit

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=list[UserOut])
async def list_users(db: DB, _: AdminUser) -> list[UserOut]:
    users = await db.execute(select(User).order_by(User.created_at))
    return [UserOut.model_validate(u) for u in users.scalars()]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def create_user(data: UserCreate, db: DB, admin: AdminUser, ctx: ReqCtx) -> UserOut:
    if (await db.execute(select(User.id).where(User.email == data.email))).first():
        raise Conflict("A user with this email already exists", details={"field": "email"})
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        display_name=data.display_name,
        role=data.role,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    record_audit(
        db,
        actor=admin,
        action="user.create",
        entity_type="user",
        entity_id=user.id,
        meta={"email": user.email, "role": user.role.value},
        ctx=ctx,
    )
    await db.commit()
    return UserOut.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(user_id: uuid.UUID, data: UserUpdate, db: DB, admin: AdminUser, ctx: ReqCtx) -> UserOut:
    user = await db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    if user.id == admin.id and ((data.role is not None and data.role != Role.ADMIN) or data.is_active is False):
        raise AppError("You cannot demote or deactivate your own account", code="forbidden", status_code=403)

    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    before = {k: getattr(user, k) for k in changes}
    for key, value in changes.items():
        setattr(user, key, value)
    if data.is_active is False:
        # Kill existing sessions immediately; access tokens die within ACCESS_TOKEN_EXPIRE_MINUTES and
        # get_current_user also rejects inactive users on every request.
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=utcnow())
        )
    record_audit(
        db,
        actor=admin,
        action="user.update",
        entity_type="user",
        entity_id=user.id,
        meta={"before": {k: str(v) for k, v in before.items()}, "after": {k: str(v) for k, v in changes.items()}},
        ctx=ctx,
    )
    await db.commit()
    return UserOut.model_validate(user)


@router.get("/audit-logs", response_model=Page[AuditLogOut])
async def list_audit_logs(
    db: DB,
    _: AdminUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
    action: Annotated[str | None, Query(max_length=64)] = None,
    entity_type: Annotated[str | None, Query(max_length=32)] = None,
) -> Page[AuditLogOut]:
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(stmt.order_by(AuditLog.created_at.desc()).limit(page_size).offset((page - 1) * page_size))
    return Page[AuditLogOut].build([AuditLogOut.model_validate(r) for r in rows.scalars()], total, page, page_size)
