from __future__ import annotations

import uuid

from pydantic import Field

from app.schemas.common import ORMModel, Slug, StrictModel


class TagRef(ORMModel):
    id: uuid.UUID
    name: str
    slug: str


class TagOut(TagRef):
    post_count: int = 0


class TagCreate(StrictModel):
    name: str = Field(min_length=1, max_length=60)
    slug: Slug | None = None


class TagUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    slug: Slug | None = None
