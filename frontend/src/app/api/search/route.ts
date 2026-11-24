import type { NextRequest } from "next/server";

import { apiUrl } from "@/lib/auth-cookies";
import type { Paginated, PostSummary } from "@/lib/types";

/** Public article search for the Cmd/Ctrl+K palette. Thin, cache-friendly proxy over FastAPI. */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const params = new URLSearchParams({ page_size: "8" });
  if (q) params.set("q", q);
  try {
    const res = await fetch(apiUrl(`/posts?${params}`), { next: { revalidate: 60 } });
    if (!res.ok) return Response.json({ items: [] });
    const data = (await res.json()) as Paginated<PostSummary>;
    const items = data.items.map((p) => ({
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      tags: p.tags.map((t) => t.name),
      author: p.author.display_name,
    }));
    return Response.json({ items }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch {
    return Response.json({ items: [] });
  }
}
