# Blog Platform HTTP API Contract (v1)

Base URL: `${API_BASE_URL}/api/v1` (e.g. `http://localhost:8000/api/v1`). All bodies are JSON.
Timestamps are ISO-8601 UTC strings. IDs are UUID strings.

## Conventions

**Auth:** `Authorization: Bearer <access_token>`. The Next.js app is a BFF: it stores the access and refresh
tokens in its own `HttpOnly; Secure; SameSite=Lax` cookies and proxies studio calls to FastAPI, attaching the
bearer header and refreshing on `401`. Browser code never sees the tokens.

**Error envelope** (every non-2xx):
```json
{ "error": { "code": "version_conflict", "message": "Human readable", "details": {} }, "request_id": "..." }
```
Codes: `unauthorized` (401), `forbidden` (403), `not_found` (404), `version_conflict` (409),
`conflict` (409, e.g. duplicate slug/email), `validation_error` (422), `bad_request` (400), `internal_error` (500).
`version_conflict.details = { "current_version": int }`.

**Pagination envelope:** `{ "items": T[], "total": int, "page": int, "page_size": int, "pages": int }`.
Query params `page` (>=1, default 1) and `page_size` (1..50, default 10).

**Enums**
- `Role`: `ADMIN | EDITOR | AUTHOR`
- `PostStatus`: `DRAFT | IN_REVIEW | SCHEDULED | PUBLISHED | ARCHIVED`

## Shared shapes

```ts
AuthorRef   = { id, display_name, role: Role, bio: string|null, avatar_url: string|null }
TagRef      = { id, name, slug }
TagOut      = TagRef & { post_count: number }            // post_count = publicly visible posts
UserOut     = { id, email, display_name, bio: string|null, avatar_url: string|null, role: Role, is_active: boolean, created_at }
TokenPair   = { access_token, refresh_token, token_type: "bearer", expires_in: number /*seconds*/, user: UserOut }

PostSummary = { id, slug, title, excerpt: string|null, cover_image_url: string|null,
                published_at, updated_at, featured: boolean, reading_time_minutes: number,
                author: AuthorRef, tags: TagRef[] }
PostPublic  = PostSummary & { content_html: string, seo_title: string|null, seo_description: string|null }

StudioPostSummary = { id, slug, title, status: PostStatus, version: number, author: AuthorRef, tags: TagRef[],
                      updated_at, published_at: string|null, scheduled_at: string|null,
                      cover_image_url: string|null, featured: boolean, word_count: number }
StudioPost  = StudioPostSummary & { excerpt, content_html, seo_title, seo_description, created_at }

RevisionSummary = { id, post_id, version: number, title, reason: string, created_at, created_by: AuthorRef|null }
Revision        = RevisionSummary & { slug, excerpt, content_html }

MediaItem   = { key, url, filename, content_type, size: number, created_at, uploader: AuthorRef|null }
AuditLogOut = { id, actor: AuthorRef|null, action: string, entity_type: string, entity_id: string|null,
                metadata: object, ip_address: string|null, request_id: string|null, created_at }
```

## Public endpoints (no auth)

| Method | Path | Notes |
|---|---|---|
| GET | `/health` (no `/api/v1` prefix) | `{status:"ok", database:"ok"}` |
| GET | `/posts?page&page_size&q&tag&sort` | `Paginated<PostSummary>`; `q` = title/excerpt search; `tag` = tag slug; `sort` = `latest` (default) or `featured` (featured stories first, then newest). |
| GET | `/posts/sitemap` | `[{ slug, updated_at }]` for all visible posts |
| GET | `/posts/{slug}` | `PostPublic` or 404 |
| GET | `/posts/redirects/{slug}` | `{ slug: "<current-slug>" }` if `slug` is an old slug of a visible post, else 404. Call this after a 404 on `/posts/{slug}`, then issue a 308 redirect. |
| GET | `/preview/{token}` | `PostPublic` (+ `status`) for any status; token is a signed, expiring preview token. 404/401 if invalid. |
| GET | `/tags` | `TagOut[]` sorted by name |
| GET | `/tags/{slug}` | `TagOut` |

"Visible" = `PUBLISHED`, or `SCHEDULED` with `scheduled_at <= now` (lazy publish; a cron also flips them).

## Auth

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `TokenPair` (401 on bad creds / inactive) |
| POST | `/auth/register` | `{ email, password (>=10 chars), display_name }` (no other fields; `role` is rejected with 422) | `201 TokenPair`. Always creates an `AUTHOR`. `409` if the email exists, `403 signup_disabled` when `ALLOW_SIGNUP=false`. |
| POST | `/auth/refresh` | `{ refresh_token }` | `TokenPair` (rotated; old refresh token revoked; reuse of a revoked token revokes the whole family → 401) |
| POST | `/auth/logout` | `{ refresh_token }` | 204 |
| GET | `/auth/me` | – | `UserOut` |

## Studio posts (auth required)

AUTHOR sees/edits only own posts, and only while `DRAFT`/`IN_REVIEW`. EDITOR/ADMIN can do everything.

| Method | Path | Body | Response / Rules |
|---|---|---|---|
| GET | `/studio/posts?page&page_size&status&q` | – | `Paginated<StudioPostSummary>` ordered by `updated_at desc` |
| POST | `/studio/posts` | `{ title, slug?, excerpt?, content_html?, cover_image_url?, seo_title?, seo_description?, tag_ids?: string[] }` | 201 `StudioPost` (status `DRAFT`, version 1). Slug auto-generated & de-duplicated if omitted. |
| GET | `/studio/posts/{id}` | – | `StudioPost` |
| PATCH | `/studio/posts/{id}` | `{ expected_version: int, title?, slug?, slug_auto?: boolean, featured?: boolean, excerpt?, content_html?, cover_image_url?, seo_title?, seo_description?, tag_ids?, create_revision?: boolean }` | `StudioPost` with `version+1`. **409 `version_conflict`** if `expected_version != version`. `featured` is EDITOR+ only (403 otherwise). Send `slug_auto: true` when the slug was derived from the title: on a collision the server picks the next free slug (`my-title-2`) and returns it, instead of a `409`. A slug typed by hand still gets `409 conflict`. Autosave sends `create_revision:false`; a revision is still snapshotted if the last one is >10 min old. Editing a PUBLISHED post (EDITOR+) re-sanitizes, records slug redirect if slug changed, and triggers revalidation. |
| DELETE | `/studio/posts/{id}` | – | 204 |
| POST | `/studio/posts/{id}/submit` | `{ expected_version? }` | `StudioPost` → `IN_REVIEW` (owner or EDITOR+) |
| POST | `/studio/posts/{id}/publish` | `{ expected_version? }` | EDITOR+ → `PUBLISHED` |
| POST | `/studio/posts/{id}/schedule` | `{ scheduled_at, expected_version? }` | EDITOR+; `scheduled_at` must be in the future → `SCHEDULED` |
| POST | `/studio/posts/{id}/unpublish` | `{ expected_version? }` | EDITOR+ → `DRAFT` |
| POST | `/studio/posts/{id}/archive` | `{ expected_version? }` | EDITOR+ → `ARCHIVED` |
| POST | `/studio/posts/{id}/preview-token` | – | `{ token, expires_at, path: "/preview/<token>" }` |
| GET | `/studio/posts/{id}/revisions` | – | `RevisionSummary[]` newest first |
| GET | `/studio/posts/{id}/revisions/{revision_id}` | – | `Revision` |
| POST | `/studio/posts/{id}/revisions/{revision_id}/restore` | `{ expected_version }` | EDITOR+; `StudioPost` |

## Tags

| Method | Path | Body | Auth |
|---|---|---|---|
| POST | `/tags` | `{ name, slug? }` | EDITOR+ → 201 `TagOut` |
| PATCH | `/tags/{id}` | `{ name?, slug? }` | EDITOR+ → `TagOut` |
| DELETE | `/tags/{id}` | – | EDITOR+ → 204 |

Authors can list tags via public `GET /tags` and attach existing tags via `tag_ids`.

## Media

| Method | Path | Notes |
|---|---|---|
| GET | `/media?page&page_size` | `Paginated<MediaItem>` (media library). Editors see everyone's uploads, authors only their own. Built from presign audit entries, so an item means an upload URL was issued, not that the `PUT` completed. |

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/media/presign` | `{ filename, content_type: "image/jpeg"|"image/png"|"image/webp"|"image/avif", size: int (bytes, <= 5 MiB) }` | `{ upload_url, public_url, key, expires_in, headers: { "Content-Type": string } }` |

The browser then does `PUT upload_url` with the file body and exactly the returned `headers`.
The R2 bucket needs a CORS rule allowing `PUT` from the frontend origin.

## Admin (ADMIN only)

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/admin/users` | – | `UserOut[]` |
| POST | `/admin/users` | `{ email, password (>=10 chars), display_name, role }` | 201 `UserOut` |
| PATCH | `/admin/users/{id}` | `{ role?, is_active?, display_name? }` | `UserOut` (admins cannot demote/deactivate themselves) |
| GET | `/admin/audit-logs?page&page_size&action&entity_type` | – | `Paginated<AuditLogOut>` newest first |

## Internal

| Method | Path | Notes |
|---|---|---|
| POST | `/internal/publish-due` | Header `X-Cron-Secret: $CRON_SECRET`. Flips due `SCHEDULED` posts to `PUBLISHED` and revalidates. Call from a free cron (GitHub Actions / cron-job.org). |

## Revalidation webhook (FastAPI → Next.js)

`POST ${FRONTEND_REVALIDATE_URL}` (e.g. `https://blog.example.com/api/revalidate`)
Header `x-revalidate-secret: $REVALIDATE_SECRET`, body:
```json
{ "slugs": ["new-slug", "old-slug"], "tags": ["python"] }
```
Next.js revalidates `/`, `/blog/{slug}` for each slug, `/tag/{tag}` for each tag, `/sitemap.xml`, `/feed.xml`.
Responds `{ revalidated: true, paths: [...] }`; 401 on bad secret.
