from __future__ import annotations

import uuid
from datetime import UTC, datetime
from functools import lru_cache
from typing import TYPE_CHECKING

import boto3
from botocore.config import Config

from app.core.config import settings

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif"}


@lru_cache
def r2_client() -> S3Client:
    return boto3.client(
        "s3",
        endpoint_url=f"https://{settings.R2_ACCOUNT_ID}.r2.cloudflarestorage.com",
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        region_name="auto",
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def build_object_key(user_id: uuid.UUID, content_type: str) -> str:
    # The extension comes from the validated MIME type, never from the user-supplied filename.
    now = datetime.now(UTC)
    return f"uploads/{user_id}/{now:%Y/%m}/{uuid.uuid4().hex}.{EXTENSIONS[content_type]}"


def presign_put(key: str, content_type: str, size: int) -> str:
    """Pre-signed PUT bound to the exact Content-Type and Content-Length (both are signed headers,
    so the browser cannot upload a different type or a larger body with this URL)."""
    return r2_client().generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.R2_BUCKET_NAME,
            "Key": key,
            "ContentType": content_type,
            "ContentLength": size,
        },
        ExpiresIn=settings.MEDIA_PRESIGN_EXPIRES_SECONDS,
        HttpMethod="PUT",
    )


def public_url(key: str) -> str:
    return f"{settings.R2_PUBLIC_BASE_URL.rstrip('/')}/{key}"
