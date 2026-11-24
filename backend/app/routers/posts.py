from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Query, Response, status
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import DB, CurrentUser, EditablePost, ReqCtx, ViewablePost
from app.core.errors import NotFound
from app.core.security import create_preview_token, decode_token, is_editor
from app.models import Post, PostRevision, PostStatus, SlugRedirect, Tag, post_tags
from app.schemas.common import Page
from app.schemas.post import (
    PostCreate,
    PostPreview,
    PostPublic,
    PostSummary,
    PostUpdate,
    PreviewTokenOut,
    RestoreIn,
    RevisionOut,
    RevisionSummary,
    ScheduleIn,
    SitemapEntry,
    SlugRedirectOut,
    StudioPost,
    StudioPostSummary,
    TransitionIn,
)
from app.services import posts as svc
from app.services.revalidate import RevalidationTargets, trigger_revalidation

public_router = APIRouter(tags=["posts"])
studio_router = APIRouter(prefix="/studio/posts", tags=["studio"])

PageNum = Annotated[int, Query(ge=1)]
PageSize = Annotated[int, Query(ge=1, le=50)]
SearchQ = Annotated[str | None, Query(max_length=100)]


def _escape_like(q: str) -> str:
    return q.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")


async def _paginate(db: AsyncSession, stmt: Select[Post], page: int, page_size: int) -> tuple[list[Post], int]:
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return list(rows), total


def _schedule_revalidation(background: BackgroundTasks, targets: RevalidationTargets) -> None:
    if targets:
        background.add_task(trigger_revalidation, targets)


# ------------------------------------------------------------------------------------------- public


@public_router.get("/posts", response_model=Page[PostSummary])
async def list_published_posts(
    db: DB,
    page: PageNum = 1,
    page_size: PageSize = 10,
    q: SearchQ = None,
    tag: Annotated[str | None, Query(max_length=80)] = None,
    sort: Annotated[Literal["latest", "featured"], Query()] = "latest",
) -> Page[PostSummary]:
    stmt = select(Post).where(svc.visible_clause())
    if q:
        pattern = f"%{_escape_like(q.strip())}%"
        stmt = stmt.where(or_(Post.title.ilike(pattern), Post.excerpt.ilike(pattern)))
    if tag:
        stmt = stmt.join(post_tags, post_tags.c.post_id == Post.id).join(Tag, Tag.id == post_tags.c.tag_id)
        stmt = stmt.where(Tag.slug == tag)
    if sort == "featured":
        stmt = stmt.order_by(Post.featured.desc(), Post.published_at.desc().nulls_last(), Post.id)
    else:
        stmt = stmt.order_by(Post.published_at.desc().nulls_last(), Post.id)
    items, total = await _paginate(db, stmt, page, page_size)
    return Page[PostSummary].build([PostSummary.model_validate(p) for p in items], total, page, page_size)


@public_router.get("/posts/sitemap", response_model=list[SitemapEntry])
async def sitemap_entries(db: DB) -> list[SitemapEntry]:
    rows = await db.execute(
        select(Post.slug, Post.updated_at).where(svc.visible_clause()).order_by(Post.published_at.desc())
    )
    return [SitemapEntry(slug=slug, updated_at=updated_at) for slug, updated_at in rows.all()]


@public_router.get("/posts/redirects/{slug}", response_model=SlugRedirectOut)
async def resolve_slug_redirect(slug: str, db: DB) -> SlugRedirectOut:
    redirect = (await db.execute(select(SlugRedirect).where(SlugRedirect.old_slug == slug))).scalar_one_or_none()
    if redirect is None or not svc.is_visible(redirect.post) or redirect.post.slug == slug:
        raise NotFound("No redirect for this slug")
    return SlugRedirectOut(slug=redirect.post.slug)


@public_router.get("/posts/{slug}", response_model=PostPublic)
async def get_published_post(slug: str, db: DB) -> PostPublic:
    post = (await db.execute(select(Post).where(Post.slug == slug, svc.visible_clause()))).scalar_one_or_none()
    if post is None:
        raise NotFound("Post not found")
    return PostPublic.model_validate(post)


@public_router.get("/preview/{token}", response_model=PostPreview)
async def get_preview(token: str, db: DB) -> PostPreview:
    payload = decode_token(token, "preview")
    try:
        post_id = uuid.UUID(payload["sub"])
    except ValueError as exc:
        raise NotFound("Post not found") from exc
    post = await db.get(Post, post_id)
    if post is None:
        raise NotFound("Post not found")
    return PostPreview.model_validate(post)


# ------------------------------------------------------------------------------------------- studio


@studio_router.get("", response_model=Page[StudioPostSummary])
async def list_studio_posts(
    db: DB,
    user: CurrentUser,
    page: PageNum = 1,
    page_size: PageSize = 20,
    status_: Annotated[PostStatus | None, Query(alias="status")] = None,
    q: SearchQ = None,
) -> Page[StudioPostSummary]:
    stmt = select(Post)
    if not is_editor(user):
        stmt = stmt.where(Post.author_id == user.id)
    if status_:
        stmt = stmt.where(Post.status == status_)
    if q:
        stmt = stmt.where(Post.title.ilike(f"%{_escape_like(q.strip())}%"))
    stmt = stmt.order_by(Post.updated_at.desc(), Post.id)
    items, total = await _paginate(db, stmt, page, page_size)
    return Page[StudioPostSummary].build([StudioPostSummary.model_validate(p) for p in items], total, page, page_size)


@studio_router.post("", response_model=StudioPost, status_code=status.HTTP_201_CREATED)
async def create_post(data: PostCreate, db: DB, user: CurrentUser, ctx: ReqCtx) -> StudioPost:
    post = await svc.create_post(db, data, user, ctx)
    await db.commit()
    return StudioPost.model_validate(post)


@studio_router.get("/{post_id}", response_model=StudioPost)
async def get_studio_post(post: ViewablePost) -> StudioPost:
    return StudioPost.model_validate(post)


@studio_router.patch("/{post_id}", response_model=StudioPost)
async def update_post(
    data: PostUpdate, post: EditablePost, db: DB, user: CurrentUser, ctx: ReqCtx, background: BackgroundTasks
) -> StudioPost:
    post, targets = await svc.update_post(db, post, data, user, ctx)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)


@studio_router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(
    post: EditablePost, db: DB, user: CurrentUser, ctx: ReqCtx, background: BackgroundTasks
) -> Response:
    targets = await svc.delete_post(db, post, user, ctx)
    await db.commit()
    _schedule_revalidation(background, targets)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@studio_router.post("/{post_id}/submit", response_model=StudioPost)
async def submit_post(
    post: EditablePost, db: DB, user: CurrentUser, ctx: ReqCtx, data: TransitionIn | None = None
) -> StudioPost:
    await svc.submit_for_review(db, post, user, ctx, data.expected_version if data else None)
    await db.commit()
    return StudioPost.model_validate(post)


@studio_router.post("/{post_id}/publish", response_model=StudioPost)
async def publish_post(
    post: ViewablePost,
    db: DB,
    user: CurrentUser,
    ctx: ReqCtx,
    background: BackgroundTasks,
    data: TransitionIn | None = None,
) -> StudioPost:
    targets = await svc.publish_post(db, post, user, ctx, data.expected_version if data else None)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)


@studio_router.post("/{post_id}/schedule", response_model=StudioPost)
async def schedule_post(
    data: ScheduleIn, post: ViewablePost, db: DB, user: CurrentUser, ctx: ReqCtx, background: BackgroundTasks
) -> StudioPost:
    targets = await svc.schedule_post(db, post, user, ctx, data.scheduled_at, data.expected_version)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)


@studio_router.post("/{post_id}/unpublish", response_model=StudioPost)
async def unpublish_post(
    post: ViewablePost,
    db: DB,
    user: CurrentUser,
    ctx: ReqCtx,
    background: BackgroundTasks,
    data: TransitionIn | None = None,
) -> StudioPost:
    targets = await svc.unpublish_post(db, post, user, ctx, data.expected_version if data else None)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)


@studio_router.post("/{post_id}/archive", response_model=StudioPost)
async def archive_post(
    post: ViewablePost,
    db: DB,
    user: CurrentUser,
    ctx: ReqCtx,
    background: BackgroundTasks,
    data: TransitionIn | None = None,
) -> StudioPost:
    targets = await svc.archive_post(db, post, user, ctx, data.expected_version if data else None)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)


@studio_router.post("/{post_id}/preview-token", response_model=PreviewTokenOut)
async def create_preview_link(post: ViewablePost) -> PreviewTokenOut:
    token, expires_at = create_preview_token(post.id)
    return PreviewTokenOut(token=token, expires_at=expires_at, path=f"/preview/{token}")


@studio_router.get("/{post_id}/revisions", response_model=list[RevisionSummary])
async def list_revisions(post: ViewablePost, db: DB) -> list[RevisionSummary]:
    revs = await db.execute(
        select(PostRevision)
        .where(PostRevision.post_id == post.id)
        .order_by(PostRevision.created_at.desc(), PostRevision.version.desc())
        .limit(100)
    )
    return [RevisionSummary.model_validate(r) for r in revs.scalars()]


@studio_router.get("/{post_id}/revisions/{revision_id}", response_model=RevisionOut)
async def get_revision(post: ViewablePost, revision_id: uuid.UUID, db: DB) -> RevisionOut:
    rev = await db.get(PostRevision, revision_id)
    if rev is None or rev.post_id != post.id:
        raise NotFound("Revision not found")
    return RevisionOut.model_validate(rev)


@studio_router.post("/{post_id}/revisions/{revision_id}/restore", response_model=StudioPost)
async def restore_revision(
    revision_id: uuid.UUID,
    data: RestoreIn,
    post: ViewablePost,
    db: DB,
    user: CurrentUser,
    ctx: ReqCtx,
    background: BackgroundTasks,
) -> StudioPost:
    targets = await svc.restore_revision(db, post, revision_id, user, ctx, data.expected_version)
    await db.commit()
    _schedule_revalidation(background, targets)
    return StudioPost.model_validate(post)
