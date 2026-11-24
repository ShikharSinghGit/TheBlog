from __future__ import annotations

import os

os.environ["ENVIRONMENT"] = "test"
# Never fall back to DATABASE_URL: the session fixture drops and recreates every table.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql://localhost:5432/blog_test")
os.environ["JWT_SECRET_KEY"] = "test-secret-key-that-is-long-enough-1234567890"
os.environ["CRON_SECRET"] = "cron-secret"
os.environ["FRONTEND_REVALIDATE_URL"] = ""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.core.db import SessionLocal, engine
from app.core.security import hash_password
from app.main import app
from app.models import Base, Role, User
from app.services import revalidate

PASSWORD = "correct-horse-battery"


@pytest.fixture(scope="session", autouse=True)
async def _schema() -> AsyncIterator[None]:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


@pytest.fixture(autouse=True)
async def _clean_tables() -> AsyncIterator[None]:
    yield
    async with engine.begin() as conn:
        tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
        await conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def revalidations(monkeypatch: pytest.MonkeyPatch) -> list[revalidate.RevalidationTargets]:
    calls: list[revalidate.RevalidationTargets] = []

    async def fake(targets: revalidate.RevalidationTargets) -> bool:
        calls.append(targets)
        return True

    # Routers import the function by name, so patch it where it's used.
    import app.routers.internal as internal_router
    import app.routers.posts as posts_router
    import app.routers.tags as tags_router

    for mod in (posts_router, tags_router, internal_router):
        monkeypatch.setattr(mod, "trigger_revalidation", fake)
    return calls


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@dataclass
class Account:
    user: User
    email: str
    headers: dict[str, str]


async def _make_user(client: AsyncClient, email: str, role: Role) -> Account:
    async with SessionLocal() as db:
        user = User(email=email, display_name=email.split("@")[0], role=role, password_hash=hash_password(PASSWORD))
        db.add(user)
        await db.commit()
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert resp.status_code == 200, resp.text
    return Account(user=user, email=email, headers={"Authorization": f"Bearer {resp.json()['access_token']}"})


@pytest.fixture
async def admin(client: AsyncClient) -> Account:
    return await _make_user(client, "admin@test.dev", Role.ADMIN)


@pytest.fixture
async def editor(client: AsyncClient) -> Account:
    return await _make_user(client, "editor@test.dev", Role.EDITOR)


@pytest.fixture
async def author(client: AsyncClient) -> Account:
    return await _make_user(client, "author@test.dev", Role.AUTHOR)


@pytest.fixture
async def author2(client: AsyncClient) -> Account:
    return await _make_user(client, "author2@test.dev", Role.AUTHOR)
