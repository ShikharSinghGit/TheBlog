from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import RequestContext
from app.models import AuditLog, User


def record_audit(
    db: AsyncSession,
    *,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | str | None = None,
    meta: dict[str, Any] | None = None,
    ctx: RequestContext | None = None,
) -> AuditLog:
    """Stage an audit entry in the caller's transaction (it commits atomically with the change)."""
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        meta=meta or {},
        ip_address=ctx.ip_address if ctx else None,
        request_id=ctx.request_id if ctx else None,
    )
    db.add(entry)
    return entry
