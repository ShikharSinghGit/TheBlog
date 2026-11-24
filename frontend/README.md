# Blog frontend (Next.js 16)

Public reader site plus the `/studio` authoring app. Talks to the FastAPI backend described in
[`../docs/API.md`](../docs/API.md).

## Run

```bash
cp .env.example .env.local   # point API_BASE_URL at the backend
npm install
npm run dev                  # http://localhost:3000, studio at /studio
```

Checks: `npx tsc --noEmit`, `npm run lint`, `npm run build`. The build succeeds without a reachable
backend: public data falls back to empty states that are cached for only ~30s.

## How it fits together

- **Caching** uses Cache Components (`cacheComponents: true`). Public reads in
  `src/lib/api/public.ts` are `use cache` functions with a 5-minute lifetime and tags (`posts`,
  `post:<slug>`, `tags`, `tag:<slug>`).
- **On-demand revalidation:** FastAPI calls `POST /api/revalidate` with `x-revalidate-secret`.
  The handler calls `revalidatePath` for `/`, `/blog/<slug>`, `/tag/<tag>`, `/sitemap.xml` and
  `/feed.xml`, and expires the matching data tags.
- **`/blog/[slug]`** sets `ensureStatic = "navigation"`, so a slug that wasn't prerendered blocks on
  its first render. That makes old slugs return a real **308** (via
  `/posts/redirects/{slug}`) and unknown slugs a real **404**.
- **Auth (BFF):** `/api/auth/login` stores the access and refresh tokens in `HttpOnly`,
  `SameSite=Lax` cookies (`Secure` in production). Browser code calls `/api/backend/<path>`,
  which forwards to FastAPI with the bearer token and rotates tokens when they expire or the
  backend returns 401. Requests that change state must come from the same origin. `src/proxy.ts`
  gates `/studio/*` and refreshes an expiring token before the render. The studio layout then
  checks the session again with `/auth/me`.
- **Sanitization:** FastAPI sanitizes HTML on write. The frontend sanitizes it again with
  DOMPurify on render, then adds heading ids and builds the table of contents.
- **Uploads:** images are compressed to WebP (≤2000px) in the browser, presigned through
  `/media/presign`, then uploaded with `PUT` directly to R2. The R2 bucket needs a CORS rule that
  allows `PUT` with `Content-Type` from your site origin.

## Layout

```
src/
  proxy.ts                      studio gate + token refresh
  app/(site)/                   /, /blog/[slug], /tag/[tag], /preview/[token]
  app/studio/login              sign-in
  app/studio/(app)/             posts table, posts/[id] editor, users, audit-logs (ADMIN)
  app/api/{auth,backend,revalidate}
  app/{sitemap.ts,robots.ts,feed.xml/route.ts}
  components/site/              feed, article (TOC), cards
  components/studio/            providers, nav, tables, editor/ (Tiptap, autosave, revisions, sidebar)
  lib/                          types, API clients, cookies, sanitize, image compression
```
