from __future__ import annotations

from urllib.parse import parse_qs, urlsplit

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import storage
from tests.conftest import Account

API = "/api/v1"


async def test_tag_management_rbac(client: AsyncClient, editor: Account, author: Account) -> None:
    assert (await client.post(f"{API}/tags", headers=author.headers, json={"name": "X"})).status_code == 403
    created = await client.post(f"{API}/tags", headers=editor.headers, json={"name": "Next.js"})
    assert created.status_code == 201
    tag = created.json()
    assert tag["slug"] == "next-js" and tag["post_count"] == 0
    assert (await client.post(f"{API}/tags", headers=editor.headers, json={"name": "next.js"})).status_code == 409

    renamed = await client.patch(f"{API}/tags/{tag['id']}", headers=editor.headers, json={"slug": "nextjs"})
    assert renamed.json()["slug"] == "nextjs"
    assert [t["slug"] for t in (await client.get(f"{API}/tags")).json()] == ["nextjs"]
    assert (await client.delete(f"{API}/tags/{tag['id']}", headers=editor.headers)).status_code == 204
    assert (await client.get(f"{API}/tags")).json() == []


async def test_presign_validation(client: AsyncClient, author: Account, monkeypatch: pytest.MonkeyPatch) -> None:
    body = {"filename": "a.gif", "content_type": "image/gif", "size": 100}
    assert (await client.post(f"{API}/media/presign", headers=author.headers, json=body)).status_code == 422

    body = {"filename": "a.webp", "content_type": "image/webp", "size": 50 * 1024 * 1024}
    too_big = await client.post(f"{API}/media/presign", headers=author.headers, json=body)
    assert too_big.status_code == 413 and too_big.json()["error"]["code"] == "file_too_large"

    body["size"] = 1000
    assert (await client.post(f"{API}/media/presign", json=body)).status_code == 401
    unconfigured = await client.post(f"{API}/media/presign", headers=author.headers, json=body)
    assert unconfigured.status_code == 503


async def test_presign_success_writes_audit(
    client: AsyncClient, author: Account, admin: Account, monkeypatch: pytest.MonkeyPatch
) -> None:
    for key, value in {
        "R2_ACCOUNT_ID": "acct123",
        "R2_ACCESS_KEY_ID": "key",
        "R2_SECRET_ACCESS_KEY": "secret",
        "R2_BUCKET_NAME": "blog-media",
        "R2_PUBLIC_BASE_URL": "https://media.example.com",
    }.items():
        monkeypatch.setattr(settings, key, value)
    storage.r2_client.cache_clear()

    resp = await client.post(
        f"{API}/media/presign",
        headers=author.headers,
        json={"filename": "../../etc/passwd.png", "content_type": "image/webp", "size": 1234},
    )
    storage.r2_client.cache_clear()
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["key"].startswith(f"uploads/{author.user.id}/") and data["key"].endswith(".webp")
    assert data["public_url"] == f"https://media.example.com/{data['key']}"
    assert data["headers"] == {"Content-Type": "image/webp"}
    parts = urlsplit(data["upload_url"])
    assert parts.netloc == "acct123.r2.cloudflarestorage.com"
    assert parts.path == f"/blog-media/{data['key']}"
    assert "X-Amz-Signature" in parse_qs(parts.query)

    mine = (await client.get(f"{API}/media", headers=author.headers)).json()
    assert mine["total"] == 1 and mine["items"][0]["url"] == data["public_url"]
    assert mine["items"][0]["uploader"]["display_name"] == "author"
    assert (await client.get(f"{API}/media", headers=admin.headers)).json()["total"] == 1  # editors see all
    assert (await client.get(f"{API}/media")).status_code == 401

    logs = (await client.get(f"{API}/admin/audit-logs?action=media.presign", headers=admin.headers)).json()
    assert logs["total"] == 1
    assert logs["items"][0]["metadata"]["content_type"] == "image/webp"
