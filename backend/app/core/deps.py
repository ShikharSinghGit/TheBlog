from __future__ import annotations

import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.core.errors import Forbidden, NotFound, Unauthorized
from app.core.security import decode_token, is_editor
from app.models import Post, PostStatus, Role, User

_bearer = HTTPBearer(auto_error=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    async for session in get_session():
        yield session


DB = Annotated[AsyncSession, Depends(get_db)]


async def get_current_user(
    db: DB,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise Unauthorized()
    payload = decode_token(credentials.credentials, "access")
    try:
        user_id = uuid.UUID(payload["sub"])
    except ValueError as exc:
        raise Unauthorized("Invalid token") from exc
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise Unauthorized("Account not found or disabled")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: Role) -> Callable[[User], Awaitable[User]]:
    """Dependency factory: `Depends(require_roles(Role.EDITOR, Role.ADMIN))`."""
    allowed = frozenset(roles)

    async def _guard(user: CurrentUser) -> User:
        if user.role not in allowed:
            raise Forbidden()
        return user

    return _guard


EditorUser = Annotated[User, Depends(require_roles(Role.EDITOR, Role.ADMIN))]
AdminUser = Annotated[User, Depends(require_roles(Role.ADMIN))]

AUTHOR_EDITABLE = frozenset({PostStatus.DRAFT, PostStatus.IN_REVIEW})


def can_view_post(user: User, post: Post) -> bool:
    return is_editor(user) or post.author_id == user.id


def can_edit_post(user: User, post: Post) -> bool:
    if is_editor(user):
        return True
    return post.author_id == user.id and post.status in AUTHOR_EDITABLE


async def get_post_for_view(post_id: uuid.UUID, db: DB, user: CurrentUser) -> Post:
    post = await db.get(Post, post_id)
    # 404 (not 403) for other authors' posts so post IDs aren't enumerable.
    if post is None or not can_view_post(user, post):
        raise NotFound("Post not found")
    return post


async def get_post_for_edit(post: Annotated[Post, Depends(get_post_for_view)], user: CurrentUser) -> Post:
    if not can_edit_post(user, post):
        raise Forbidden("Authors can only edit their own posts while in DRAFT or IN_REVIEW")
    return post


ViewablePost = Annotated[Post, Depends(get_post_for_view)]
EditablePost = Annotated[Post, Depends(get_post_for_edit)]


@dataclass(slots=True)
class RequestContext:
    ip_address: str | None
    user_agent: str | None
    request_id: str | None


def get_request_context(request: Request) -> RequestContext:
    forwarded = request.headers.get("x-forwarded-for")
    ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else None)
    return RequestContext(
        ip_address=ip,
        user_agent=request.headers.get("user-agent"),
        request_id=getattr(request.state, "request_id", None),
    )


ReqCtx = Annotated[RequestContext, Depends(get_request_context)]
