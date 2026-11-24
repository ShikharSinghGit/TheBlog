from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import Field

from app.schemas.common import AuthorRef, ORMModel, StrictModel

ImageMime = Literal["image/jpeg", "image/png", "image/webp", "image/avif"]


class PresignIn(StrictModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: ImageMime
    size: int = Field(gt=0)


class PresignOut(ORMModel):
    upload_url: str
    public_url: str
    key: str
    expires_in: int
    headers: dict[str, str]


class MediaItem(ORMModel):
    key: str
    url: str
    filename: str
    content_type: str
    size: int
    created_at: datetime
    uploader: AuthorRef | None


class AuditLogOut(ORMModel):
    id: uuid.UUID
    actor: AuthorRef | None
    action: str
    entity_type: str
    entity_id: str | None
    metadata: dict[str, Any] = Field(validation_alias="meta")
    ip_address: str | None
    request_id: str | None
    created_at: datetime


class PublishDueOut(ORMModel):
    published: int
