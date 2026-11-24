from __future__ import annotations

import logging
from dataclasses import dataclass, field

import httpx

from app.core.config import settings

logger = logging.getLogger("app.revalidate")


@dataclass(slots=True)
class RevalidationTargets:
    slugs: set[str] = field(default_factory=set)
    tags: set[str] = field(default_factory=set)

    def __bool__(self) -> bool:
        return bool(self.slugs or self.tags)

    def merge(self, other: RevalidationTargets) -> None:
        self.slugs |= other.slugs
        self.tags |= other.tags


async def trigger_revalidation(targets: RevalidationTargets) -> bool:
    """POST to the Next.js `/api/revalidate` route. Best effort: failures are logged, never raised,
    because pages also have a time-based ISR fallback."""
    if not settings.FRONTEND_REVALIDATE_URL or not settings.REVALIDATE_SECRET:
        logger.info("revalidation skipped (not configured)", extra={"slugs": sorted(targets.slugs)})
        return False
    payload = {"slugs": sorted(targets.slugs), "tags": sorted(targets.tags)}
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                settings.FRONTEND_REVALIDATE_URL,
                json=payload,
                headers={"x-revalidate-secret": settings.REVALIDATE_SECRET},
            )
        resp.raise_for_status()
    except httpx.HTTPError:
        logger.exception("revalidation request failed", extra={"payload": payload})
        return False
    logger.info("revalidation triggered", extra={"payload": payload})
    return True
