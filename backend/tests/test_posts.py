from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient
from sqlalchemy import update

from app.core.db import SessionLocal
from app.models import Post
from app.services.revalidate import RevalidationTargets
from tests.conftest import Account

API = "/api/v1"


async def _create(client: AsyncClient, acct: Account, **body: Any) -> dict[str, Any]:
    body.setdefault("title", "My First Post")
    body.setdefault("content_html", "<p>Hello</p>")
    resp = await client.post(f"{API}/studio/posts", headers=acct.headers, json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()  # type: ignore[no-any-return]


async def _publish(client: AsyncClient, editor: Account, post: dict[str, Any]) -> dict[str, Any]:
    resp = await client.post(f"{API}/studio/posts/{post['id']}/publish", headers=editor.headers, json={})
    assert resp.status_code == 200, resp.text
    return resp.json()  # type: ignore[no-any-return]


async def test_create_generates_unique_slug_and_sanitizes(client: AsyncClient, author: Account) -> None:
    a = await _create(
        client,
        author,
        content_html='<p onclick="x()">Hi<script>alert(1)</script></p>'
        '<img src="javascript:alert(1)" onerror="x()">'
        '<a href="https://ex.com" target="_blank">l</a>',
    )
    b = await _create(client, author)
    assert a["slug"] == "my-first-post"
    assert b["slug"] == "my-first-post-2"
    assert a["status"] == "DRAFT" and a["version"] == 1
    html = a["content_html"]
    assert "<script" not in html and "onclick" not in html and "onerror" not in html
    assert "javascript:" not in html
    assert 'rel="noopener noreferrer nofollow"' in html


async def test_autosave_optimistic_locking(client: AsyncClient, author: Account) -> None:
    post = await _create(client, author)
    url = f"{API}/studio/posts/{post['id']}"
    ok = await client.patch(url, headers=author.headers, json={"expected_version": 1, "title": "Edited"})
    assert ok.status_code == 200
    assert ok.json()["version"] == 2

    stale = await client.patch(url, headers=author.headers, json={"expected_version": 1, "title": "Stale"})
    assert stale.status_code == 409
    assert stale.json()["error"] == {
        "code": "version_conflict",
        "message": stale.json()["error"]["message"],
        "details": {"current_version": 2},
    }
    assert (await client.get(url, headers=author.headers)).json()["title"] == "Edited"


async def test_author_rbac(client: AsyncClient, author: Account, author2: Account, editor: Account) -> None:
    post = await _create(client, author)
    url = f"{API}/studio/posts/{post['id']}"

    # Other authors can't see or touch it (404 hides existence).
    assert (await client.get(url, headers=author2.headers)).status_code == 404
    assert (await client.patch(url, headers=author2.headers, json={"expected_version": 1})).status_code == 404
    assert (await client.delete(url, headers=author2.headers)).status_code == 404
    listing = (await client.get(f"{API}/studio/posts", headers=author2.headers)).json()
    assert listing["total"] == 0

    # Authors cannot publish or schedule.
    assert (await client.post(f"{url}/publish", headers=author.headers, json={})).status_code == 403
    future = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    sched = await client.post(f"{url}/schedule", headers=author.headers, json={"scheduled_at": future})
    assert sched.status_code == 403

    # Authors can submit for review and still edit while IN_REVIEW.
    submitted = await client.post(f"{url}/submit", headers=author.headers, json={"expected_version": 1})
    assert submitted.json()["status"] == "IN_REVIEW"
    assert (
        await client.patch(url, headers=author.headers, json={"expected_version": 2, "title": "x"})
    ).status_code == 200

    # Once published, the author can no longer edit or delete it.
    await _publish(client, editor, post)
    assert (
        await client.patch(url, headers=author.headers, json={"expected_version": 4, "title": "y"})
    ).status_code == 403
    assert (await client.delete(url, headers=author.headers)).status_code == 403
    # ...but editors can.
    assert (
        await client.patch(url, headers=editor.headers, json={"expected_version": 4, "title": "y"})
    ).status_code == 200


async def test_publish_flow_visibility_and_revalidation(
    client: AsyncClient, author: Account, editor: Account, revalidations: list[RevalidationTargets]
) -> None:
    tag = (await client.post(f"{API}/tags", headers=editor.headers, json={"name": "Python"})).json()
    post = await _create(
        client,
        author,
        title="Async Python",
        tag_ids=[tag["id"]],
        content_html="<h2>Intro</h2><p>" + "word " * 500 + "</p>",
    )

    assert (await client.get(f"{API}/posts/async-python")).status_code == 404
    assert revalidations == []

    published = await _publish(client, editor, post)
    assert published["status"] == "PUBLISHED" and published["published_at"]
    assert revalidations[-1].slugs == {"async-python"} and revalidations[-1].tags == {"python"}

    feed = (await client.get(f"{API}/posts")).json()
    assert feed["total"] == 1
    item = feed["items"][0]
    assert item["reading_time_minutes"] == 3
    assert "content_html" not in item
    assert item["excerpt"].startswith("Intro")

    by_tag = (await client.get(f"{API}/posts", params={"tag": "python"})).json()
    assert by_tag["total"] == 1
    assert (await client.get(f"{API}/posts", params={"tag": "nope"})).json()["total"] == 0
    assert (await client.get(f"{API}/posts", params={"q": "async"})).json()["total"] == 1
    assert (await client.get(f"{API}/tags/python")).json()["post_count"] == 1

    detail = (await client.get(f"{API}/posts/async-python")).json()
    assert "<h2>Intro</h2>" in detail["content_html"]
    assert (await client.get(f"{API}/posts/sitemap")).json()[0]["slug"] == "async-python"

    unpub = await client.post(f"{API}/studio/posts/{post['id']}/unpublish", headers=editor.headers, json={})
    assert unpub.json()["status"] == "DRAFT"
    assert (await client.get(f"{API}/posts/async-python")).status_code == 404
    assert len(revalidations) == 2


async def test_slug_change_after_publish_creates_redirect(
    client: AsyncClient, author: Account, editor: Account, revalidations: list[RevalidationTargets]
) -> None:
    post = await _create(client, author, title="Old Title")
    pub = await _publish(client, editor, post)
    url = f"{API}/studio/posts/{post['id']}"

    r1 = await client.patch(url, headers=editor.headers, json={"expected_version": pub["version"], "slug": "new-title"})
    assert r1.status_code == 200
    assert revalidations[-1].slugs == {"old-title", "new-title"}
    r2 = await client.patch(
        url, headers=editor.headers, json={"expected_version": r1.json()["version"], "slug": "newest-title"}
    )
    assert r2.status_code == 200

    assert (await client.get(f"{API}/posts/old-title")).status_code == 404
    # Chains resolve straight to the current slug.
    assert (await client.get(f"{API}/posts/redirects/old-title")).json() == {"slug": "newest-title"}
    assert (await client.get(f"{API}/posts/redirects/new-title")).json() == {"slug": "newest-title"}
    assert (await client.get(f"{API}/posts/redirects/unknown")).status_code == 404

    # Slug collisions are rejected.
    other = await _create(client, author, title="Other")
    clash = await client.patch(
        f"{API}/studio/posts/{other['id']}",
        headers=author.headers,
        json={"expected_version": 1, "slug": "newest-title"},
    )
    assert clash.status_code == 409

    # Invalid slugs fail validation.
    bad = await client.patch(
        f"{API}/studio/posts/{other['id']}", headers=author.headers, json={"expected_version": 1, "slug": "Bad Slug!"}
    )
    assert bad.status_code == 422


async def test_schedule_and_publish_due(
    client: AsyncClient, author: Account, editor: Account, revalidations: list[RevalidationTargets]
) -> None:
    post = await _create(client, author, title="Future")
    future = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    sched = await client.post(
        f"{API}/studio/posts/{post['id']}/schedule", headers=editor.headers, json={"scheduled_at": future}
    )
    assert sched.status_code == 200 and sched.json()["status"] == "SCHEDULED"
    assert (await client.get(f"{API}/posts/future")).status_code == 404

    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    bad = await client.post(
        f"{API}/studio/posts/{post['id']}/schedule", headers=editor.headers, json={"scheduled_at": past}
    )
    assert bad.status_code == 422

    # Simulate time passing.
    async with SessionLocal() as db:
        await db.execute(update(Post).values(scheduled_at=datetime.now(UTC) - timedelta(minutes=1)))
        await db.commit()
    # Lazily visible even before the cron runs.
    assert (await client.get(f"{API}/posts/future")).status_code == 200

    assert (await client.post(f"{API}/internal/publish-due")).status_code == 401
    due = await client.post(f"{API}/internal/publish-due", headers={"X-Cron-Secret": "cron-secret"})
    assert due.json() == {"published": 1}
    assert revalidations[-1].slugs == {"future"}
    detail = (await client.get(f"{API}/studio/posts/{post['id']}", headers=editor.headers)).json()
    assert detail["status"] == "PUBLISHED"


async def test_revisions_and_restore(client: AsyncClient, author: Account, editor: Account) -> None:
    post = await _create(client, author, title="V1", content_html="<p>one</p>")
    url = f"{API}/studio/posts/{post['id']}"
    await client.patch(
        url,
        headers=author.headers,
        json={"expected_version": 1, "title": "V2", "content_html": "<p>two</p>", "create_revision": True},
    )

    revs = (await client.get(f"{url}/revisions", headers=author.headers)).json()
    assert [r["version"] for r in revs] == [2, 1]
    first = revs[-1]
    full = (await client.get(f"{url}/revisions/{first['id']}", headers=author.headers)).json()
    assert full["content_html"] == "<p>one</p>"

    # Authors cannot restore; editors can (with version check).
    assert (
        await client.post(
            f"{url}/revisions/{first['id']}/restore", headers=author.headers, json={"expected_version": 2}
        )
    ).status_code == 403
    stale = await client.post(
        f"{url}/revisions/{first['id']}/restore", headers=editor.headers, json={"expected_version": 1}
    )
    assert stale.status_code == 409
    restored = await client.post(
        f"{url}/revisions/{first['id']}/restore", headers=editor.headers, json={"expected_version": 2}
    )
    assert restored.status_code == 200
    assert restored.json()["title"] == "V1" and restored.json()["version"] == 3


async def test_preview_token(client: AsyncClient, author: Account) -> None:
    post = await _create(client, author, title="Secret draft")
    tok = (await client.post(f"{API}/studio/posts/{post['id']}/preview-token", headers=author.headers)).json()
    assert tok["path"] == f"/preview/{tok['token']}"
    preview = await client.get(f"{API}/preview/{tok['token']}")
    assert preview.status_code == 200
    assert preview.json()["status"] == "DRAFT"
    assert (await client.get(f"{API}/preview/not-a-token")).status_code == 401
    # Access tokens are not accepted as preview tokens.
    access = author.headers["Authorization"].split()[1]
    assert (await client.get(f"{API}/preview/{access}")).status_code == 401


async def test_delete_post(client: AsyncClient, author: Account) -> None:
    post = await _create(client, author)
    url = f"{API}/studio/posts/{post['id']}"
    assert (await client.delete(url, headers=author.headers)).status_code == 204
    assert (await client.get(url, headers=author.headers)).status_code == 404


async def test_featured_flag_is_editor_only_and_sorts_first(
    client: AsyncClient, author: Account, editor: Account
) -> None:
    first = await _create(client, author, title="Older")
    second = await _create(client, author, title="Newer")
    await _publish(client, editor, first)
    await _publish(client, editor, second)

    denied = await client.patch(
        f"{API}/studio/posts/{first['id']}", headers=author.headers, json={"expected_version": 2, "featured": True}
    )
    assert denied.status_code == 403
    ok = await client.patch(
        f"{API}/studio/posts/{first['id']}", headers=editor.headers, json={"expected_version": 2, "featured": True}
    )
    assert ok.status_code == 200 and ok.json()["featured"] is True

    latest = [p["slug"] for p in (await client.get(f"{API}/posts")).json()["items"]]
    featured = (await client.get(f"{API}/posts", params={"sort": "featured"})).json()["items"]
    assert latest == ["newer", "older"]
    assert [p["slug"] for p in featured] == ["older", "newer"] and featured[0]["featured"] is True
    assert (await client.get(f"{API}/posts", params={"sort": "bogus"})).status_code == 422


async def test_auto_slug_collision_is_deduplicated_but_manual_slug_is_not(
    client: AsyncClient, author: Account, author2: Account
) -> None:
    first = await _create(client, author, title="Notes from my first week")
    second = await _create(client, author2, title="Untitled story")
    url = f"{API}/studio/posts/{second['id']}"

    # Slug derived from the headline: the server finds the next free one instead of failing the autosave.
    auto = await client.patch(
        url,
        headers=author2.headers,
        json={"expected_version": 1, "title": "Notes from my first week", "slug": first["slug"], "slug_auto": True},
    )
    assert auto.status_code == 200, auto.text
    assert auto.json()["slug"] == "notes-from-my-first-week-2"

    # A slug typed by hand is still rejected on conflict.
    manual = await client.patch(url, headers=author2.headers, json={"expected_version": 2, "slug": first["slug"]})
    assert manual.status_code == 409 and manual.json()["error"]["code"] == "conflict"
