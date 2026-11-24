import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { apiUrl } from "@/lib/auth-cookies";
import type { Paginated, PostPublic, PostSummary, TagOut } from "@/lib/types";

/**
 * Public, cacheable reads from FastAPI. Every function is a `use cache` scope tagged so
 * `/api/revalidate` can invalidate it on demand; time-based revalidation is the fallback.
 *
 * Failures (backend down, e.g. during `next build`) are cached only briefly so the site
 * recovers on its own as soon as the API is reachable again.
 */

type FetchResult<T> = { kind: "ok"; data: T } | { kind: "not_found" } | { kind: "error" };

async function getJson<T>(path: string): Promise<FetchResult<T>> {
  try {
    const res = await fetch(apiUrl(path), { headers: { Accept: "application/json" } });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", data: (await res.json()) as T };
  } catch {
    return { kind: "error" };
  }
}

const POST_LIFE = { stale: 300, revalidate: 300, expire: 60 * 60 * 24 } as const;
const ERROR_LIFE = { stale: 30, revalidate: 30, expire: 300 } as const;

export const EMPTY_PAGE: Paginated<never> = { items: [], total: 0, page: 1, page_size: 10, pages: 0 };

export interface PostListQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  tag?: string;
  sort?: "latest" | "featured";
}

export async function getPosts(query: PostListQuery): Promise<Paginated<PostSummary> & { unavailable?: boolean }> {
  "use cache";
  cacheTag("posts");
  if (query.tag) cacheTag(`tag:${query.tag}`);

  const params = new URLSearchParams();
  params.set("page", String(query.page ?? 1));
  params.set("page_size", String(query.pageSize ?? 10));
  if (query.q) params.set("q", query.q);
  if (query.tag) params.set("tag", query.tag);
  if (query.sort === "featured") params.set("sort", "featured");

  const result = await getJson<Paginated<PostSummary>>(`/posts?${params}`);
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data;
  }
  cacheLife(ERROR_LIFE);
  return { ...EMPTY_PAGE, unavailable: result.kind === "error" };
}

export async function getPost(slug: string): Promise<PostPublic | null> {
  "use cache";
  cacheTag("posts", `post:${slug}`);
  const result = await getJson<PostPublic>(`/posts/${encodeURIComponent(slug)}`);
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data;
  }
  cacheLife(ERROR_LIFE);
  return null;
}

/** Resolves an old slug to the post's current slug (via `slug_redirects`). */
export async function getSlugRedirect(slug: string): Promise<string | null> {
  "use cache";
  cacheTag("posts", `post:${slug}`);
  const result = await getJson<{ slug: string }>(`/posts/redirects/${encodeURIComponent(slug)}`);
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data.slug;
  }
  cacheLife(ERROR_LIFE);
  return null;
}

export async function getSitemapEntries(): Promise<{ slug: string; updated_at: string }[]> {
  "use cache";
  cacheTag("posts");
  const result = await getJson<{ slug: string; updated_at: string }[]>("/posts/sitemap");
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data;
  }
  cacheLife(ERROR_LIFE);
  return [];
}

export async function getTags(): Promise<TagOut[]> {
  "use cache";
  cacheTag("tags", "posts");
  const result = await getJson<TagOut[]>("/tags");
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data;
  }
  cacheLife(ERROR_LIFE);
  return [];
}

export async function getTag(slug: string): Promise<TagOut | null> {
  "use cache";
  cacheTag("tags", `tag:${slug}`);
  const result = await getJson<TagOut>(`/tags/${encodeURIComponent(slug)}`);
  if (result.kind === "ok") {
    cacheLife(POST_LIFE);
    return result.data;
  }
  cacheLife(ERROR_LIFE);
  return null;
}

/** Preview tokens are short-lived secrets: never cached. */
export async function getPreview(token: string): Promise<PostPublic | null> {
  const res = await fetch(apiUrl(`/preview/${encodeURIComponent(token)}`), { cache: "no-store" }).catch(() => null);
  if (!res || !res.ok) return null;
  return (await res.json()) as PostPublic;
}

/** Up to `limit` stories to read next: same-topic first, then the newest others. */
export async function getRelatedPosts(slug: string, tagSlugs: string[], limit = 3): Promise<PostSummary[]> {
  "use cache";
  cacheTag("posts", `post:${slug}`);
  const picked = new Map<string, PostSummary>();
  const take = (items: PostSummary[]) => {
    for (const p of items) if (p.slug !== slug && picked.size < limit && !picked.has(p.id)) picked.set(p.id, p);
  };
  for (const tag of tagSlugs) take((await getPosts({ tag, pageSize: limit + 1 })).items);
  if (picked.size < limit) take((await getPosts({ pageSize: limit + 2 })).items);
  cacheLife(picked.size ? POST_LIFE : ERROR_LIFE);
  return [...picked.values()];
}
