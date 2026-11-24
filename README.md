# Blog Platform

A full-stack blog with a FastAPI API, a Next.js reader site plus `/studio` authoring app, Neon Postgres, and Cloudflare R2 media storage. Every piece fits in a free tier.

```
backend/    FastAPI · SQLAlchemy 2 (async) · Alembic · JWT + refresh rotation · RBAC · nh3 sanitization · R2 presign
frontend/   Next.js App Router · editorial public site · Tiptap studio · ISR + on-demand revalidation · DOMPurify · SEO (OG, JSON-LD, sitemap, RSS)
docs/API.md HTTP contract between the two
```

## Architecture

```
Browser ──► Next.js (Vercel)
              ├─ public pages: server components, ISR (5 min) + on-demand revalidation
              ├─ /api/auth/*        BFF login/logout → HttpOnly cookies (tokens never reach browser JS)
              ├─ /api/backend/*     authenticated proxy → FastAPI (adds bearer, refreshes on 401)
              └─ /api/revalidate    ◄── FastAPI webhook (x-revalidate-secret)
                      │
              FastAPI (Render / Koyeb / any container host) ──► Neon Postgres (pooled)
                      └─ presigned PUT URL ──► browser uploads WebP directly to Cloudflare R2
GitHub Actions cron ──► POST /api/v1/internal/publish-due (scheduled posts)
```

### Pages

| Route | What it is |
|---|---|
| `/` | Featured hero story, topic filter bar, Latest / Featured sort, card grid, empty and loading states |
| `/blog/[slug]` | Reading progress bar, breadcrumb, author card, sticky table of contents with scroll-spy, code blocks with Copy, related stories |
| `/tag/[tag]` | Topic page |
| `/login`, `/signup` | Public sign-in and self-serve sign-up (new accounts are always contributors, see below) |
| `/studio` | Stories table with status filters in the sidebar (All Stories, Drafts, In Review, Scheduled, Published, Archived) |
| `/studio/posts/[id]` | Distraction-free editor with a settings drawer: General & Cover, SEO & Social (Google snippet preview), History (restore) |
| `/studio/media` | Media library (your uploads; editors see everyone's) |
| `/studio/users`, `/studio/audit-logs` | Team & Roles and Audit Log (admin only) |

Press `Cmd/Ctrl + K` anywhere on the public site to search stories. Light and dark themes follow the system and can be switched from the navbar.

### Roles

| Capability | AUTHOR | EDITOR | ADMIN |
|---|:-:|:-:|:-:|
| Create posts, upload media | ✓ | ✓ | ✓ |
| Edit / autosave / delete own posts while `DRAFT` or `IN_REVIEW` | ✓ | ✓ | ✓ |
| Submit own draft for review | ✓ | ✓ | ✓ |
| View and edit any post, in any status | | ✓ | ✓ |
| Publish, schedule, unpublish, archive, restore revisions | | ✓ | ✓ |
| Manage tags | | ✓ | ✓ |
| Manage users and roles, read audit logs | | | ✓ |

**Sign-up:** anyone can create an account at `/signup`, and it is always an `AUTHOR` (can draft and send for review, never publish). Admins promote people from Team & Roles. To close public sign-ups, set `ALLOW_SIGNUP=false` on the API. There is no email verification, password reset or rate limiting yet, so put the API behind your host's rate limiting before opening sign-ups to the public.

The API enforces every rule above (`app/core/deps.py`, `app/services/posts.py`). The UI only hides controls the user can't use. Authors get a `404`, not a `403`, for other authors' posts, so post IDs can't be probed.

### Rules worth knowing

- **Optimistic locking:** every edit sends `expected_version`. If it doesn't match, the API returns `409 version_conflict` with `current_version`, and the studio stops autosaving and shows an alert.
- **Revisions:** a snapshot is taken on create, on every status change, on manual save, on restore, and on autosave at most once every 10 minutes.
- **Slug redirects:** changing the slug of a post that has been published records a `slug_redirects` row pointing at the post's id, so chains like a→b→c always lead to the current slug. `/blog/<old>` answers with a 308.
- **Scheduling:** a post whose `scheduled_at` has passed is visible right away, even before a cron runs. The GitHub Actions cron then marks it `PUBLISHED` and triggers revalidation.
- **Sanitization:** HTML is cleaned when it is written (`nh3` allow-list; links get `rel="noopener noreferrer nofollow"`) and again when it is rendered (`isomorphic-dompurify`).
- **Audit log:** logins (including failed ones), user changes, every post transition, tag changes and media presigns are recorded, together with the IP address and request ID.

## Local development

Prerequisites: Python 3.12+ with [uv](https://docs.astral.sh/uv/), Node 20+, and Postgres (`docker compose up -d db` or a local install).

```bash
# 1. Database
docker compose up -d db                  # creates databases blog and blog_test

# 2. API  → http://localhost:8000/docs
cd backend
cp .env.example .env                     # adjust DATABASE_URL if not using compose
uv sync
uv run alembic upgrade head
uv run python -m scripts.seed            # 4 authors + 8 long-form stories, password ChangeMe123!
                                         # admin@ / editor@ / author@ / lukas@example.com
uv run fastapi dev app/main.py

# 3. Web  → http://localhost:3000 and http://localhost:3000/studio
cd ../frontend
cp .env.example .env.local
npm install
npm run dev
```

Image uploads need R2 credentials. Without them, `/media/presign` returns `503 storage_unavailable` and the rest of the app keeps working.

### Checks

```bash
cd backend  && uv run pytest -q && uv run mypy app scripts tests && uv run ruff check . && uv run ruff format --check .
cd frontend && npm run typecheck && npm run lint && npm run build
```

The seed script is idempotent: re-running it refreshes the demo stories in place and never touches existing users' roles or passwords. The seed content lives in `backend/scripts/seed_content.py`; cover and avatar images are Unsplash URLs.

Tests run against a real Postgres database (`TEST_DATABASE_URL`, default `postgresql://localhost:5432/blog_test`). The test suite drops and recreates every table in that database, so never point it at a database with data you need. CI (`.github/workflows/ci.yml`) runs all of these checks.

## Deploying for free

1. **Neon:** create a project. Use the **pooled** connection string (its host contains `-pooler`) as the API's `DATABASE_URL`. The app strips `sslmode`/`channel_binding`, turns on TLS, turns off asyncpg's statement cache for PgBouncer, and uses `NullPool` so the database can scale to zero. Run migrations once with the **direct** connection string:
   `DATABASE_URL=<direct-url> uv run alembic upgrade head && uv run python -m scripts.seed`
2. **Cloudflare R2:** create a bucket, an API token with Object Read & Write access, and a public URL (an r2.dev subdomain or a custom domain) to use as `R2_PUBLIC_BASE_URL`. Add a CORS rule so the browser can upload:
   ```json
   [{ "AllowedOrigins": ["https://your-site.vercel.app"], "AllowedMethods": ["PUT"],
      "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
   ```
3. **API:** deploy `backend/` (it includes a `Dockerfile`) to a free container host such as Render or Koyeb. Set every variable from `backend/.env.example`, with `ENVIRONMENT=production`, a random `JWT_SECRET_KEY`, `REVALIDATE_SECRET`, `CRON_SECRET`, and `CORS_ORIGINS=https://your-site.vercel.app`. In production the API won't start if `JWT_SECRET_KEY` is still the default or `REVALIDATE_SECRET` is missing or shorter than 16 characters.
4. **Web:** import `frontend/` into Vercel. Set `API_BASE_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SITE_NAME` and `REVALIDATE_SECRET`, using the same value as the API. Set the API's `FRONTEND_REVALIDATE_URL` to `https://your-site.vercel.app/api/revalidate`.
5. **Cron:** in the GitHub repository settings, add the secrets `API_BASE_URL` and `CRON_SECRET`. `.github/workflows/publish-scheduled.yml` then calls the publish endpoint every 10 minutes.

Free-tier hosts put idle containers to sleep. Readers don't notice, because they get statically generated pages from Vercel. Only the first studio request after an idle period pays the cold start.
