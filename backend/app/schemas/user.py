from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import EmailStr, Field, HttpUrl, field_validator

from app.models import Role
from app.schemas.common import ORMModel, StrictModel


class UserOut(ORMModel):
    id: uuid.UUID
    email: str
    display_name: str
    bio: str | None = None
    avatar_url: str | None = None
    role: Role
    is_active: bool
    created_at: datetime


class LoginIn(StrictModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()


class SignupIn(StrictModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=256)
    display_name: str = Field(min_length=1, max_length=120)

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()


class RefreshIn(StrictModel):
    refresh_token: str = Field(min_length=20, max_length=256)


class TokenPair(ORMModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int
    user: UserOut


class UserCreate(StrictModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=256)
    display_name: str = Field(min_length=1, max_length=120)
    role: Role = Role.AUTHOR
    bio: str | None = Field(default=None, max_length=400)
    avatar_url: HttpUrl | None = None

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()


class UserUpdate(StrictModel):
    role: Role | None = None
    is_active: bool | None = None
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    bio: str | None = Field(default=None, max_length=400)
    avatar_url: HttpUrl | None = None
