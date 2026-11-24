"""Post lifecycle: create/update with optimistic locking, revisions, slug redirects, status transitions,
audit logging, and collection of Next.js revalidation targets.

Functions stage changes on the session; the caller commits and then fires revalidation (so the
frontend never re-renders from uncommitted state).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from slugify import slugify
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.deps import RequestContext
from app.core.errors import AppError, Conflict, Forbidden, NotFound, VersionConflict
from app.core.security import is_editor
from app.models import Post, PostRevision, PostStatus, SlugRedirect, Tag, User
from app.schemas.post import PostCreate, PostUpdate
from app.services.audit import record_audit
from app.services.html import make_excerpt, sanitize_html
from app.services.revalidate import RevalidationTargets

AUTOSAVE_REVISION_INTERVAL = timedelta(minutes=10)
PUBLIC_STATUSES = frozenset({PostStatus.PUBLISHED, PostStatus.SCHEDULED})


def utcnow() -> datetime:
    return datetime.now(UTC)


def visible_clause(now: datetime | None = None) -> ColumnElement[bool]:
    """Publicly visible: PUBLISHED, or SCHEDULED whose time has come (lazy publish; cron flips status)."""
    now = now or utcnow()
    return or_(
        Post.status == PostStatus.PUBLISHED,
        and_(Post.status == PostStatus.SCHEDULED, Post.scheduled_at <= now),
    )


def is_visible(post: Post, now: datetime | None = None) -> bool:
    now = now or utcnow()
    if post.status == PostStatus.PUBLISHED:
        return True
    return post.status == PostStatus.SCHEDULED and post.scheduled_at is not None and post.scheduled_at <= now


def targets_for(post: Post, *extra_slugs: str) -> RevalidationTargets:
    return RevalidationTargets(slugs={post.slug, *extra_slugs}, tags={t.slug for t in post.tags})


# ------------------------------------------------------------------------------------------ helpers


def check_version(post: Post, expected: int | None) -> None:
    if expected is not None and expected != post.version:
        raise VersionConflict(post.version)


async def _slug_taken(db: AsyncSession, slug: str, exclude_id: uuid.UUID | None = None) -> bool:
    stmt = select(Post.id).where(Post.slug == slug)
    if exclude_id is not None:
        stmt = stmt.where(Post.id != exclude_id)
    return (await db.execute(stmt.limit(1))).first() is not None


async def unique_slug(db: AsyncSession, base: str, exclude_id: uuid.UUID | None = None) -> str:
    base = slugify(base, max_length=180, word_boundary=True) or "post"
    candidate, n = base, 2
    while await _slug_taken(db, candidate, exclude_id):
        candidate = f"{base}-{n}"
        n += 1
    return candidate


async def _load_tags(db: AsyncSession, tag_ids: list[uuid.UUID]) -> list[Tag]:
    if not tag_ids:
        return []
    tags = list((await db.execute(select(Tag).where(Tag.id.in_(set(tag_ids))))).scalars())
    if len(tags) != len(set(tag_ids)):
        raise AppError("One or more tags do not exist", code="validation_error")
    return tags


async def snapshot_revision(db: AsyncSession, post: Post, actor: User | None, reason: str) -> PostRevision:
    rev = PostRevision(
        post_id=post.id,
        version=post.version,
        title=post.title,
        slug=post.slug,
        excerpt=post.excerpt,
        content_html=post.content_html,
        reason=reason,
        created_by_id=actor.id if actor else None,
    )
    db.add(rev)
    return rev


async def _record_slug_change(db: AsyncSession, post: Post, old_slug: str) -> None:
    """Keep old public URLs working. Redirects point at the post id, so chains (a→b→c) always resolve
    to the current slug without rewriting older rows."""
    await db.execute(delete(SlugRedirect).where(SlugRedirect.old_slug == post.slug))
    exists = (await db.execute(select(SlugRedirect.id).where(SlugRedirect.old_slug == old_slug))).first()
    if exists is None:
        db.add(SlugRedirect(old_slug=old_slug, post_id=post.id))


# --------------------------------------------------------------------------------------- operations


async def create_post(db: AsyncSession, data: PostCreate, actor: User, ctx: RequestContext) -> Post:
    if data.slug:
        if await _slug_taken(db, data.slug):
            raise Conflict("Slug already in use", details={"field": "slug"})
        slug = data.slug
    else:
        slug = await unique_slug(db, data.title)
    content = sanitize_html(data.content_html)
    post = Post(
        id=uuid.uuid4(),
        author_id=actor.id,
        author=actor,
        title=data.title,
        slug=slug,
        excerpt=data.excerpt,
        content_html=content,
        cover_image_url=str(data.cover_image_url) if data.cover_image_url else None,
        seo_title=data.seo_title,
        seo_description=data.seo_description,
        status=PostStatus.DRAFT,
        version=1,
        tags=await _load_tags(db, data.tag_ids or []),
    )
    db.add(post)
    await db.flush()
    await snapshot_revision(db, post, actor, "created")
    record_audit(
        db,
        actor=actor,
        action="post.create",
        entity_type="post",
        entity_id=post.id,
        meta={"title": post.title, "slug": post.slug},
        ctx=ctx,
    )
    return post


async def update_post(
    db: AsyncSession, post: Post, data: PostUpdate, actor: User, ctx: RequestContext
) -> tuple[Post, RevalidationTargets]:
    check_version(post, data.expected_version)
    fields = data.model_dump(
        exclude_unset=True, exclude={"expected_version", "create_revision", "tag_ids", "slug_auto"}
    )
    if "featured" in fields:
        if fields["featured"] is None:
            fields.pop("featured")
        elif not is_editor(actor):
            raise Forbidden("Only editors and admins can feature a story")
    was_visible = is_visible(post)
    old_slug, old_tags = post.slug, {t.slug for t in post.tags}

    if "slug" in fields and fields["slug"] is not None and fields["slug"] != post.slug:
        if data.slug_auto:
            fields["slug"] = await unique_slug(db, fields["slug"], exclude_id=post.id)
        elif await _slug_taken(db, fields["slug"], exclude_id=post.id):
            raise Conflict("Slug already in use", details={"field": "slug"})
    elif "slug" in fields:
        fields.pop("slug")

    if "content_html" in fields:
        fields["content_html"] = sanitize_html(fields["content_html"])
    if fields.get("cover_image_url") is not None:
        fields["cover_image_url"] = str(fields["cover_image_url"])
    if "title" in fields and fields["title"] is None:
        fields.pop("title")

    for key, value in fields.items():
        setattr(post, key, value)
    if data.tag_ids is not None:
        post.tags = await _load_tags(db, data.tag_ids)

    post.version += 1
    post.updated_at = utcnow()

    if post.slug != old_slug and post.published_at is not None:
        await _record_slug_change(db, post, old_slug)

    last_rev_at = (
        await db.execute(select(func.max(PostRevision.created_at)).where(PostRevision.post_id == post.id))
    ).scalar_one_or_none()
    if data.create_revision or last_rev_at is None or utcnow() - last_rev_at >= AUTOSAVE_REVISION_INTERVAL:
        await snapshot_revision(db, post, actor, "manual_save" if data.create_revision else "autosave")

    if data.create_revision or was_visible:
        # Autosaves are high-frequency; only audit explicit saves and edits to live posts.
        record_audit(
            db,
            actor=actor,
            action="post.update",
            entity_type="post",
            entity_id=post.id,
            meta={"version": post.version, "fields": sorted(fields)},
            ctx=ctx,
        )

    targets = RevalidationTargets()
    if was_visible or is_visible(post):
        targets = targets_for(post, old_slug)
        targets.tags |= old_tags
    return post, targets


async def _transition(
    db: AsyncSession,
    post: Post,
    actor: User,
    ctx: RequestContext,
    *,
    to: PostStatus,
    action: str,
    expected_version: int | None,
    meta: dict[str, object] | None = None,
) -> RevalidationTargets:
    check_version(post, expected_version)
    was_visible = is_visible(post)
    from_status = post.status
    post.status = to
    post.version += 1
    post.updated_at = utcnow()
    await snapshot_revision(db, post, actor, action.removeprefix("post."))
    record_audit(
        db,
        actor=actor,
        action=action,
        entity_type="post",
        entity_id=post.id,
        meta={"from": from_status.value, "to": to.value, "slug": post.slug, **(meta or {})},
        ctx=ctx,
    )
    if was_visible or is_visible(post):
        return targets_for(post)
    return RevalidationTargets()


async def submit_for_review(
    db: AsyncSession, post: Post, actor: User, ctx: RequestContext, expected_version: int | None
) -> RevalidationTargets:
    if post.status != PostStatus.DRAFT:
        raise Conflict("Only drafts can be submitted for review", code="invalid_transition")
    return await _transition(
        db, post, actor, ctx, to=PostStatus.IN_REVIEW, action="post.submit", expected_version=expected_version
    )


def _ensure_publishable(post: Post) -> None:
    if not post.title.strip():
        raise AppError("A title is required before publishing", code="validation_error")
    if post.status == PostStatus.ARCHIVED:
        raise Conflict("Unarchive (unpublish) the post before publishing", code="invalid_transition")


async def publish_post(
    db: AsyncSession, post: Post, actor: User, ctx: RequestContext, expected_version: int | None
) -> RevalidationTargets:
    _require_editor(actor)
    _ensure_publishable(post)
    now = utcnow()
    if post.published_at is None or post.status == PostStatus.SCHEDULED:
        post.published_at = now
    post.scheduled_at = None
    if not post.excerpt:
        post.excerpt = make_excerpt(post.content_html) or None
    return await _transition(
        db, post, actor, ctx, to=PostStatus.PUBLISHED, action="post.publish", expected_version=expected_version
    )


async def schedule_post(
    db: AsyncSession,
    post: Post,
    actor: User,
    ctx: RequestContext,
    scheduled_at: datetime,
    expected_version: int | None,
) -> RevalidationTargets:
    _require_editor(actor)
    _ensure_publishable(post)
    if post.status == PostStatus.PUBLISHED:
        raise Conflict("Post is already published; unpublish it first", code="invalid_transition")
    post.scheduled_at = scheduled_at
    post.published_at = scheduled_at
    if not post.excerpt:
        post.excerpt = make_excerpt(post.content_html) or None
    return await _transition(
        db,
        post,
        actor,
        ctx,
        to=PostStatus.SCHEDULED,
        action="post.schedule",
        expected_version=expected_version,
        meta={"scheduled_at": scheduled_at.isoformat()},
    )


async def unpublish_post(
    db: AsyncSession, post: Post, actor: User, ctx: RequestContext, expected_version: int | None
) -> RevalidationTargets:
    _require_editor(actor)
    if post.status not in {PostStatus.PUBLISHED, PostStatus.SCHEDULED, PostStatus.ARCHIVED}:
        raise Conflict("Post is not published, scheduled or archived", code="invalid_transition")
    if post.status == PostStatus.SCHEDULED and not is_visible(post):
        post.published_at = None  # never went live
    post.scheduled_at = None
    return await _transition(
        db, post, actor, ctx, to=PostStatus.DRAFT, action="post.unpublish", expected_version=expected_version
    )


async def archive_post(
    db: AsyncSession, post: Post, actor: User, ctx: RequestContext, expected_version: int | None
) -> RevalidationTargets:
    _require_editor(actor)
    if post.status == PostStatus.ARCHIVED:
        raise Conflict("Post is already archived", code="invalid_transition")
    post.scheduled_at = None
    return await _transition(
        db, post, actor, ctx, to=PostStatus.ARCHIVED, action="post.archive", expected_version=expected_version
    )


async def restore_revision(
    db: AsyncSession,
    post: Post,
    revision_id: uuid.UUID,
    actor: User,
    ctx: RequestContext,
    expected_version: int,
) -> RevalidationTargets:
    _require_editor(actor)
    check_version(post, expected_version)
    rev = await db.get(PostRevision, revision_id)
    if rev is None or rev.post_id != post.id:
        raise NotFound("Revision not found")
    old_slug = post.slug
    if rev.slug != post.slug and await _slug_taken(db, rev.slug, exclude_id=post.id):
        raise Conflict("The revision's slug is now used by another post", details={"field": "slug"})
    post.title, post.slug, post.excerpt, post.content_html = rev.title, rev.slug, rev.excerpt, rev.content_html
    post.version += 1
    post.updated_at = utcnow()
    if post.slug != old_slug and post.published_at is not None:
        await _record_slug_change(db, post, old_slug)
    await snapshot_revision(db, post, actor, f"restore:v{rev.version}")
    record_audit(
        db,
        actor=actor,
        action="post.restore_revision",
        entity_type="post",
        entity_id=post.id,
        meta={"revision_id": str(rev.id), "revision_version": rev.version},
        ctx=ctx,
    )
    return targets_for(post, old_slug) if is_visible(post) else RevalidationTargets()


async def delete_post(db: AsyncSession, post: Post, actor: User, ctx: RequestContext) -> RevalidationTargets:
    targets = targets_for(post) if is_visible(post) else RevalidationTargets()
    record_audit(
        db,
        actor=actor,
        action="post.delete",
        entity_type="post",
        entity_id=post.id,
        meta={"title": post.title, "slug": post.slug, "status": post.status.value},
        ctx=ctx,
    )
    await db.delete(post)
    return targets


async def publish_due_posts(db: AsyncSession) -> tuple[int, RevalidationTargets]:
    now = utcnow()
    due = list(
        (
            await db.execute(
                select(Post)
                .where(Post.status == PostStatus.SCHEDULED, Post.scheduled_at <= now)
                .with_for_update(skip_locked=True)
            )
        ).scalars()
    )
    targets = RevalidationTargets()
    for post in due:
        post.status = PostStatus.PUBLISHED
        post.published_at = post.scheduled_at or now
        post.scheduled_at = None
        post.version += 1
        await snapshot_revision(db, post, None, "scheduled_publish")
        record_audit(
            db,
            actor=None,
            action="post.publish_scheduled",
            entity_type="post",
            entity_id=post.id,
            meta={"slug": post.slug},
        )
        targets.merge(targets_for(post))
    return len(due), targets


def _require_editor(actor: User) -> None:
    if not is_editor(actor):
        raise Forbidden("Only editors and admins can change publication status")
