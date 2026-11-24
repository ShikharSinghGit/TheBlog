import { timingSafeEqual } from "node:crypto";

import { revalidatePath, revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";

import { jsonError } from "@/lib/server/request";

/**
 * On-demand revalidation webhook called by FastAPI whenever a post is published, updated,
 * unpublished or archived. Body: { slugs: string[], tags: string[] }.
 */

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,199}$/;

function secretMatches(provided: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === "string" && SLUG_RE.test(v)))].slice(0, 100);
}

export async function POST(request: NextRequest) {
  if (!secretMatches(request.headers.get("x-revalidate-secret"))) {
    return jsonError(401, "unauthorized", "Invalid revalidation secret");
  }

  let body: { slugs?: unknown; tags?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // An empty body is allowed: revalidate the shared listing pages only.
  }
  const slugs = cleanList(body.slugs);
  const tags = cleanList(body.tags);

  const paths = ["/", "/sitemap.xml", "/feed.xml", ...slugs.map((s) => `/blog/${s}`), ...tags.map((t) => `/tag/${t}`)];
  for (const path of paths) revalidatePath(path);

  // Data-level tags used by the `use cache` fetchers in src/lib/api/public.ts.
  // `{ expire: 0 }`: readers should see a published/unpublished post immediately.
  revalidateTag("posts", { expire: 0 });
  revalidateTag("tags", { expire: 0 });
  for (const s of slugs) revalidateTag(`post:${s}`, { expire: 0 });
  for (const t of tags) revalidateTag(`tag:${t}`, { expire: 0 });

  return Response.json({ revalidated: true, paths, now: new Date().toISOString() });
}
