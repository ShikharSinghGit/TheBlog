from __future__ import annotations

import hmac
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Header

from app.core.config import settings
from app.core.deps import DB
from app.core.errors import Unauthorized
from app.schemas.misc import PublishDueOut
from app.services.posts import publish_due_posts
from app.services.revalidate import trigger_revalidation

router = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)


@router.post("/publish-due", response_model=PublishDueOut)
async def publish_due(
    db: DB,
    background: BackgroundTasks,
    x_cron_secret: Annotated[str | None, Header()] = None,
) -> PublishDueOut:
    """Flip due SCHEDULED posts to PUBLISHED. Call from a free cron (e.g. GitHub Actions every 5 min)."""
    if (
        not settings.CRON_SECRET
        or not x_cron_secret
        or not hmac.compare_digest(x_cron_secret.encode(), settings.CRON_SECRET.encode())
    ):
        raise Unauthorized("Invalid cron secret")
    count, targets = await publish_due_posts(db)
    await db.commit()
    if targets:
        background.add_task(trigger_revalidation, targets)
    return PublishDueOut(published=count)
