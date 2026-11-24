import type { MetadataRoute } from "next";

import { getSitemapEntries, getTags } from "@/lib/api/public";
import { absoluteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, tags] = await Promise.all([getSitemapEntries(), getTags()]);
  const latest = posts.reduce<string | undefined>((max, p) => (!max || p.updated_at > max ? p.updated_at : max), undefined);

  return [
    { url: absoluteUrl("/"), lastModified: latest, changeFrequency: "daily", priority: 1 },
    ...posts.map((p) => ({
      url: absoluteUrl(`/blog/${p.slug}`),
      lastModified: p.updated_at,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...tags
      .filter((t) => t.post_count > 0)
      .map((t) => ({ url: absoluteUrl(`/tag/${t.slug}`), changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
