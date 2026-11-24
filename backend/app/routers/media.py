from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.core.config import settings
from app.core.deps import DB, CurrentUser, ReqCtx
from app.core.errors import AppError
from app.core.security import is_editor
from app.models import AuditLog
from app.schemas.common import AuthorRef, Page
from app.schemas.misc import MediaItem, PresignIn, PresignOut
from app.services import storage
from app.services.audit import record_audit

router = APIRouter(prefix="/media", tags=["media"])


@router.post("/presign", response_model=PresignOut)
async def presign_upload(data: PresignIn, db: DB, user: CurrentUser, ctx: ReqCtx) -> PresignOut:
    if data.size > settings.MEDIA_MAX_BYTES:
        raise AppError(
            f"File too large (max {settings.MEDIA_MAX_BYTES // (1024 * 1024)} MiB)",
            code="file_too_large",
            status_code=413,
            details={"max_bytes": settings.MEDIA_MAX_BYTES},
        )
    if not settings.r2_configured:
        raise AppError("Media storage is not configured", code="storage_unavailable", status_code=503)

    key = storage.build_object_key(user.id, data.content_type)
    upload_url = storage.presign_put(key, data.content_type, data.size)
    url = storage.public_url(key)
    record_audit(
        db,
        actor=user,
        action="media.presign",
        entity_type="media",
        entity_id=key,
        meta={"filename": data.filename[:255], "content_type": data.content_type, "size": data.size, "public_url": url},
        ctx=ctx,
    )
    await db.commit()
    return PresignOut(
        upload_url=upload_url,
        public_url=url,
        key=key,
        expires_in=settings.MEDIA_PRESIGN_EXPIRES_SECONDS,
        headers={"Content-Type": data.content_type},
    )


@router.get("", response_model=Page[MediaItem])
async def list_media(
    db: DB,
    user: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=60)] = 24,
) -> Page[MediaItem]:
    """Media library. Built from upload (presign) audit entries: editors see everyone's uploads,
    authors only their own. An entry means an upload URL was issued, not that the PUT completed."""
    stmt = select(AuditLog).where(AuditLog.action == "media.presign")
    if not is_editor(user):
        stmt = stmt.where(AuditLog.actor_id == user.id)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        (await db.execute(stmt.order_by(AuditLog.created_at.desc()).limit(page_size).offset((page - 1) * page_size)))
        .scalars()
        .all()
    )
    items = [
        MediaItem(
            key=r.entity_id or "",
            url=str(r.meta.get("public_url", "")),
            filename=str(r.meta.get("filename", "")),
            content_type=str(r.meta.get("content_type", "")),
            size=int(r.meta.get("size", 0)),
            created_at=r.created_at,
            uploader=AuthorRef.model_validate(r.actor) if r.actor else None,
        )
        for r in rows
    ]
    return Page[MediaItem].build(items, total, page, page_size)
