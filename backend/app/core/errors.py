from __future__ import annotations

from typing import Any


class AppError(Exception):
    """Domain error rendered as the standard `{error: {code, message, details}}` envelope."""

    status_code = 400
    code = "bad_request"

    def __init__(
        self,
        message: str | None = None,
        *,
        details: Any = None,
        code: str | None = None,
        status_code: int | None = None,
    ) -> None:
        self.message = message or self.__class__.__doc__ or self.code
        self.details = details
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        super().__init__(self.message)


class Unauthorized(AppError):
    """Authentication required."""

    status_code = 401
    code = "unauthorized"


class Forbidden(AppError):
    """You do not have permission to perform this action."""

    status_code = 403
    code = "forbidden"


class NotFound(AppError):
    """Resource not found."""

    status_code = 404
    code = "not_found"


class Conflict(AppError):
    """Resource conflict."""

    status_code = 409
    code = "conflict"


class VersionConflict(Conflict):
    """This post was modified elsewhere. Reload to get the latest version."""

    code = "version_conflict"

    def __init__(self, current_version: int) -> None:
        super().__init__(details={"current_version": current_version})
