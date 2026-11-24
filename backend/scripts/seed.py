"""Idempotent seed: authors (ADMIN / EDITOR / AUTHOR), topics and long-form sample stories.

Usage:  uv run python -m scripts.seed
Env:    SEED_PASSWORD (default: "ChangeMe123!"). Change real passwords immediately after first login.

Safe to run repeatedly: users are matched by email and posts by slug, and existing seed rows are
refreshed in place (so editing scripts/seed_content.py and re-running updates the demo site).
The four prototype posts/tags from the first version of this script are removed.
"""

from __future__ import annotations

import asyncio
import os
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.security import hash_password
from app.models import Post, PostRevision, PostStatus, Tag, User
from app.services.html import make_excerpt, sanitize_html
from scripts.seed_content import AUTHORS, LEGACY_POST_SLUGS, LEGACY_TAG_SLUGS, POSTS, TAGS


async def seed(db: AsyncSession) -> None:
    password = os.environ.get("SEED_PASSWORD", "ChangeMe123!")

    # --- authors -----------------------------------------------------------------------------
    users: dict[str, User] = {}
    for spec in AUTHORS:
        user = (await db.execute(select(User).where(User.email == spec["email"]))).scalar_one_or_none()
        if user is None:
            user = User(
                email=spec["email"],
                display_name=spec["name"],
                role=spec["role"],
                password_hash=hash_password(password),
            )
            db.add(user)
            print(f"+ user {spec['email']} ({spec['role'].value})")
        # Profile fields are owned by the seed; role and password are never touched on existing users.
        user.display_name, user.bio, user.avatar_url = spec["name"], spec["bio"], spec["avatar"]
        users[spec["email"]] = user

    # --- remove prototype content ------------------------------------------------------------
    removed = await db.execute(delete(Post).where(Post.slug.in_(LEGACY_POST_SLUGS)))
    if removed.rowcount:  # type: ignore[attr-defined]
        print(f"- removed {removed.rowcount} legacy posts")  # type: ignore[attr-defined]
    await db.execute(delete(Tag).where(Tag.slug.in_(LEGACY_TAG_SLUGS)))

    # --- topics ------------------------------------------------------------------------------
    tags: dict[str, Tag] = {}
    for name, slug in TAGS:
        tag = (await db.execute(select(Tag).where(Tag.slug == slug))).scalar_one_or_none()
        if tag is None:
            tag = Tag(name=name, slug=slug)
            db.add(tag)
            print(f"+ tag {slug}")
        else:
            tag.name = name
        tags[slug] = tag
    await db.flush()

    # --- stories -----------------------------------------------------------------------------
    now = datetime.now(UTC)
    for spec in POSTS:
        status: PostStatus = spec["status"]
        content = sanitize_html(spec["content"])
        published_at: datetime | None
        scheduled_at: datetime | None
        if status == PostStatus.PUBLISHED:
            published_at, scheduled_at = now - timedelta(days=spec["days_ago"], hours=3), None
        elif status == PostStatus.SCHEDULED:
            scheduled_at = now + timedelta(days=spec["days_ahead"])
            published_at = scheduled_at
        else:
            published_at = scheduled_at = None

        post = (await db.execute(select(Post).where(Post.slug == spec["slug"]))).scalar_one_or_none()
        created = post is None
        if post is None:
            post = Post(slug=spec["slug"], author=users[spec["author"]], title=spec["title"])
            db.add(post)
        post.title = spec["title"]
        post.author = users[spec["author"]]
        post.content_html = content
        post.excerpt = spec.get("excerpt") or make_excerpt(content)
        post.cover_image_url = spec["cover"]
        post.seo_description = spec.get("seo_description")
        post.status = status
        post.featured = bool(spec.get("featured", False))
        post.published_at, post.scheduled_at = published_at, scheduled_at
        post.tags = [tags[t] for t in spec["tags"]]
        await db.flush()
        if created:
            db.add(
                PostRevision(
                    post_id=post.id,
                    version=post.version,
                    title=post.title,
                    slug=post.slug,
                    excerpt=post.excerpt,
                    content_html=content,
                    reason="seed",
                )
            )
        print(f"{'+' if created else '~'} post {post.slug} ({post.status.value})")
    await db.commit()


async def main() -> None:
    async with SessionLocal() as db:
        await seed(db)
    await engine.dispose()
    print("seed complete")


if __name__ == "__main__":
    asyncio.run(main())
