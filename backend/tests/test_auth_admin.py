from __future__ import annotations

import pytest
from httpx import AsyncClient

from app.core.config import settings
from tests.conftest import PASSWORD, Account


async def test_health(client: AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "ok"}
    assert resp.headers["x-request-id"]


async def test_login_failure_uses_error_envelope(client: AsyncClient, author: Account) -> None:
    resp = await client.post("/api/v1/auth/login", json={"email": author.email, "password": "wrong-password"})
    assert resp.status_code == 401
    body = resp.json()
    assert body["error"]["code"] == "invalid_credentials"
    assert body["request_id"]


async def test_me_requires_auth(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "unauthorized"


async def test_me(client: AsyncClient, author: Account) -> None:
    resp = await client.get("/api/v1/auth/me", headers=author.headers)
    assert resp.status_code == 200
    assert resp.json()["role"] == "AUTHOR"
    assert "password_hash" not in resp.json()


async def test_refresh_rotation_and_reuse_detection(client: AsyncClient, author: Account) -> None:
    login = (await client.post("/api/v1/auth/login", json={"email": author.email, "password": PASSWORD})).json()
    first = login["refresh_token"]

    rotated = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})
    assert rotated.status_code == 200
    second = rotated.json()["refresh_token"]
    assert second != first

    # Replaying the old token is treated as theft: the whole family is revoked.
    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})
    assert reuse.status_code == 401
    assert reuse.json()["error"]["code"] == "token_reused"
    assert (await client.post("/api/v1/auth/refresh", json={"refresh_token": second})).status_code == 401


async def test_logout_revokes_refresh_token(client: AsyncClient, author: Account) -> None:
    login = (await client.post("/api/v1/auth/login", json={"email": author.email, "password": PASSWORD})).json()
    assert (await client.post("/api/v1/auth/logout", json={"refresh_token": login["refresh_token"]})).status_code == 204
    resp = await client.post("/api/v1/auth/refresh", json={"refresh_token": login["refresh_token"]})
    assert resp.status_code == 401


async def test_admin_endpoints_are_admin_only(client: AsyncClient, editor: Account, author: Account) -> None:
    for acct in (editor, author):
        assert (await client.get("/api/v1/admin/users", headers=acct.headers)).status_code == 403
        assert (await client.get("/api/v1/admin/audit-logs", headers=acct.headers)).status_code == 403


async def test_admin_user_management(client: AsyncClient, admin: Account) -> None:
    created = await client.post(
        "/api/v1/admin/users",
        headers=admin.headers,
        json={"email": "New@Test.dev", "password": "a-long-password", "display_name": "New", "role": "AUTHOR"},
    )
    assert created.status_code == 201, created.text
    user = created.json()
    assert user["email"] == "new@test.dev"

    dup = await client.post(
        "/api/v1/admin/users",
        headers=admin.headers,
        json={"email": "new@test.dev", "password": "a-long-password", "display_name": "Dup"},
    )
    assert dup.status_code == 409

    login = await client.post("/api/v1/auth/login", json={"email": "new@test.dev", "password": "a-long-password"})
    token = login.json()["access_token"]

    promoted = await client.patch(f"/api/v1/admin/users/{user['id']}", headers=admin.headers, json={"role": "EDITOR"})
    assert promoted.json()["role"] == "EDITOR"

    deactivated = await client.patch(
        f"/api/v1/admin/users/{user['id']}", headers=admin.headers, json={"is_active": False}
    )
    assert deactivated.json()["is_active"] is False
    # Existing access token is rejected immediately for deactivated users.
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 401

    # Admins can't lock themselves out.
    self_demote = await client.patch(
        f"/api/v1/admin/users/{admin.user.id}", headers=admin.headers, json={"role": "AUTHOR"}
    )
    assert self_demote.status_code == 403

    logs = (await client.get("/api/v1/admin/audit-logs?entity_type=user", headers=admin.headers)).json()
    actions = {item["action"] for item in logs["items"]}
    assert {"user.create", "user.update", "auth.login"} <= actions


async def test_signup_creates_author_and_logs_in(client: AsyncClient) -> None:
    body = {"email": "Fresh@Test.dev", "password": "a-long-password", "display_name": "Fresh Face"}
    resp = await client.post("/api/v1/auth/register", json=body)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["user"]["role"] == "AUTHOR" and data["user"]["email"] == "fresh@test.dev"
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200

    assert (await client.post("/api/v1/auth/register", json=body)).status_code == 409
    # Privilege escalation via the signup body is rejected (extra fields are forbidden).
    evil = await client.post("/api/v1/auth/register", json={**body, "email": "e@test.dev", "role": "ADMIN"})
    assert evil.status_code == 422
    short = await client.post("/api/v1/auth/register", json={**body, "email": "s@test.dev", "password": "short"})
    assert short.status_code == 422


async def test_signup_can_be_disabled(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ALLOW_SIGNUP", False)
    resp = await client.post(
        "/api/v1/auth/register", json={"email": "x@test.dev", "password": "a-long-password", "display_name": "X"}
    )
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "signup_disabled"
