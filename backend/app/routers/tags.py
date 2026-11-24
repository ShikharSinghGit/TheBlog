from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Response, status
from slugify import slugify
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql import Subquery

from app.core.deps import DB, EditorUser, ReqCtx
from app.core.errors import AppError, Conflict, NotFound
from app.models import Post, Tag, post_tags
from app.schemas.tag import TagCreate, TagOut, TagUpdate
from app.services.audit import record_audit
from app.services.posts import visible_clause
from app.services.revalidate import RevalidationTargets, trigger_revalidation

router = APIRouter(prefix="/tags", tags=["tags"])


def _count_subquery() -> Subquery:
    return (
        select(post_tags.c.tag_id, func.count().label("post_count"))
        .join(Post, Post.id == post_tags.c.post_id)
        .where(visible_clause())
        .group_by(post_tags.c.tag_id)
        .subquery()
    )


async def _tag_out(db: AsyncSession, tag: Tag) -> TagOut:
    counts = _count_subquery()
    count = (await db.execute(select(counts.c.post_count).where(counts.c.tag_id == tag.id))).scalar_one_or_none()
    return TagOut(id=tag.id, name=tag.name, slug=tag.slug, post_count=count or 0)


async def _ensure_unique(db: AsyncSession, name: str, slug: str, exclude: uuid.UUID | None = None) -> None:
    stmt = select(Tag).where((func.lower(Tag.name) == name.lower()) | (Tag.slug == slug))
    if exclude:
        stmt = stmt.where(Tag.id != exclude)
    if (await db.execute(stmt.limit(1))).first():
        raise Conflict("A tag with this name or slug already exists")


@router.get("", response_model=list[TagOut])
async def list_tags(db: DB) -> list[TagOut]:
    counts = _count_subquery()
    rows = await db.execute(
        select(Tag, func.coalesce(counts.c.post_count, 0))
        .outerjoin(counts, counts.c.tag_id == Tag.id)
        .order_by(Tag.name)
    )
    return [TagOut(id=t.id, name=t.name, slug=t.slug, post_count=c) for t, c in rows.all()]


@router.get("/{slug}", response_model=TagOut)
async def get_tag(slug: str, db: DB) -> TagOut:
    tag = (await db.execute(select(Tag).where(Tag.slug == slug))).scalar_one_or_none()
    if tag is None:
        raise NotFound("Tag not found")
    return await _tag_out(db, tag)


@router.post("", response_model=TagOut, status_code=status.HTTP_201_CREATED)
async def create_tag(data: TagCreate, db: DB, user: EditorUser, ctx: ReqCtx) -> TagOut:
    slug = data.slug or slugify(data.name, max_length=80)
    if not slug:
        raise AppError("Tag name must contain letters or digits", code="validation_error")
    await _ensure_unique(db, data.name, slug)
    tag = Tag(name=data.name, slug=slug)
    db.add(tag)
    await db.flush()
    record_audit(
        db,
        actor=user,
        action="tag.create",
        entity_type="tag",
        entity_id=tag.id,
        meta={"name": tag.name, "slug": tag.slug},
        ctx=ctx,
    )
    await db.commit()
    return TagOut(id=tag.id, name=tag.name, slug=tag.slug, post_count=0)


@router.patch("/{tag_id}", response_model=TagOut)
async def update_tag(
    tag_id: uuid.UUID, data: TagUpdate, db: DB, user: EditorUser, ctx: ReqCtx, background: BackgroundTasks
) -> TagOut:
    tag = await db.get(Tag, tag_id)
    if tag is None:
        raise NotFound("Tag not found")
    old_slug = tag.slug
    name = data.name or tag.name
    slug = data.slug or tag.slug
    await _ensure_unique(db, name, slug, exclude=tag.id)
    tag.name, tag.slug = name, slug
    record_audit(
        db,
        actor=user,
        action="tag.update",
        entity_type="tag",
        entity_id=tag.id,
        meta={"name": name, "slug": slug, "old_slug": old_slug},
        ctx=ctx,
    )
    await db.commit()
    background.add_task(trigger_revalidation, RevalidationTargets(tags={old_slug, slug}))
    return await _tag_out(db, tag)


@router.delete("/{tag_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_tag(tag_id: uuid.UUID, db: DB, user: EditorUser, ctx: ReqCtx, background: BackgroundTasks) -> Response:
    tag = await db.get(Tag, tag_id)
    if tag is None:
        raise NotFound("Tag not found")
    record_audit(
        db,
        actor=user,
        action="tag.delete",
        entity_type="tag",
        entity_id=tag.id,
        meta={"name": tag.name, "slug": tag.slug},
        ctx=ctx,
    )
    slug = tag.slug
    await db.delete(tag)
    await db.commit()
    background.add_task(trigger_revalidation, RevalidationTargets(tags={slug}))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
