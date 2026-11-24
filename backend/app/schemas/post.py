from __future__ import annotations

import uuid
from datetime import UTC, datetime

from pydantic import AwareDatetime, Field, HttpUrl, computed_field, field_validator

from app.models import PostStatus
from app.schemas.common import AuthorRef, ORMModel, Slug, StrictModel
from app.schemas.tag import TagRef
from app.services.html import reading_time_minutes, strip_tags


class PostSummary(ORMModel):
    id: uuid.UUID
    slug: str
    title: str
    excerpt: str | None
    cover_image_url: str | None
    published_at: datetime | None
    updated_at: datetime
    featured: bool = False
    author: AuthorRef
    tags: list[TagRef]
    # Not serialized; only used to compute reading time.
    content_html: str = Field(default="", exclude=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def reading_time_minutes(self) -> int:
        return reading_time_minutes(self.content_html)


class PostPublic(PostSummary):
    content_html: str = ""  # re-include in output
    seo_title: str | None
    seo_description: str | None


class PostPreview(PostPublic):
    status: PostStatus


class SitemapEntry(ORMModel):
    slug: str
    updated_at: datetime


class SlugRedirectOut(ORMModel):
    slug: str


class StudioPostSummary(ORMModel):
    id: uuid.UUID
    slug: str
    title: str
    status: PostStatus
    version: int
    author: AuthorRef
    tags: list[TagRef]
    updated_at: datetime
    published_at: datetime | None
    scheduled_at: datetime | None
    cover_image_url: str | None = None
    featured: bool = False
    # Not serialized; only used to compute the word count.
    content_html: str = Field(default="", exclude=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def word_count(self) -> int:
        return len(strip_tags(self.content_html).split())


class StudioPost(StudioPostSummary):
    excerpt: str | None
    content_html: str
    cover_image_url: str | None
    seo_title: str | None
    seo_description: str | None
    created_at: datetime


def _empty_to_none(v: object) -> object:
    return None if isinstance(v, str) and not v.strip() else v


class _PostFields(StrictModel):
    excerpt: str | None = Field(default=None, max_length=500)
    content_html: str | None = Field(default=None, max_length=500_000)
    cover_image_url: HttpUrl | None = None
    seo_title: str | None = Field(default=None, max_length=70)
    seo_description: str | None = Field(default=None, max_length=170)
    tag_ids: list[uuid.UUID] | None = Field(default=None, max_length=20)

    @field_validator("excerpt", "cover_image_url", "seo_title", "seo_description", mode="before")
    @classmethod
    def _blank_is_none(cls, v: object) -> object:
        return _empty_to_none(v)


class PostCreate(_PostFields):
    title: str = Field(min_length=1, max_length=200)
    slug: Slug | None = None

    @field_validator("slug", mode="before")
    @classmethod
    def _blank_slug(cls, v: object) -> object:
        return _empty_to_none(v)


class PostUpdate(_PostFields):
    expected_version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: Slug | None = None
    featured: bool | None = None
    # True when the slug was derived from the title rather than typed by the writer: on a collision the
    # server picks the next free slug ("my-title-2") instead of rejecting the save.
    slug_auto: bool = False
    create_revision: bool = False


class TransitionIn(StrictModel):
    expected_version: int | None = Field(default=None, ge=1)


class ScheduleIn(TransitionIn):
    scheduled_at: AwareDatetime

    @field_validator("scheduled_at")
    @classmethod
    def _future(cls, v: datetime) -> datetime:
        v = v.astimezone(UTC)
        if v <= datetime.now(UTC):
            raise ValueError("scheduled_at must be in the future")
        return v


class RestoreIn(StrictModel):
    expected_version: int = Field(ge=1)


class RevisionSummary(ORMModel):
    id: uuid.UUID
    post_id: uuid.UUID
    version: int
    title: str
    reason: str
    created_at: datetime
    created_by: AuthorRef | None


class RevisionOut(RevisionSummary):
    slug: str
    excerpt: str | None
    content_html: str


class PreviewTokenOut(ORMModel):
    token: str
    expires_at: datetime
    path: str
