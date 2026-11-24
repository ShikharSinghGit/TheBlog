from __future__ import annotations

import math
import re
import uuid
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.models import Role

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _validate_slug(v: str) -> str:
    v = v.strip().lower()
    if not SLUG_RE.fullmatch(v):
        raise ValueError("slug must be lowercase letters, digits and single hyphens (e.g. 'my-first-post')")
    return v


Slug = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(_validate_slug)]


class StrictModel(BaseModel):
    """Request bodies: reject unknown fields and strip whitespace."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class AuthorRef(ORMModel):
    id: uuid.UUID
    display_name: str
    role: Role
    bio: str | None = None
    avatar_url: str | None = None


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
    pages: int

    @classmethod
    def build(cls, items: list[Any], total: int, page: int, page_size: int) -> Page[T]:
        return cls(items=items, total=total, page=page, page_size=page_size, pages=max(1, math.ceil(total / page_size)))
