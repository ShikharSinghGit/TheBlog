import { FileSearch, ServerCrash, X } from "lucide-react";
import Link from "next/link";

import { Pagination } from "@/components/site/pagination";
import { FeaturedCard, PostCard } from "@/components/site/post-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getPosts, getTags } from "@/lib/api/public";
import type { PostSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Sort = "latest" | "featured";

export function firstParam(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim().slice(0, 200) : undefined;
}

export function pageParam(v: string | string[] | undefined): number {
  const n = Number.parseInt(firstParam(v) ?? "1", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1;
}

export function sortParam(v: string | string[] | undefined): Sort {
  return firstParam(v) === "featured" ? "featured" : "latest";
}

function feedHref({ tag, q, sort }: { tag?: string; q?: string; sort?: Sort }): string {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (tag) p.set("tag", tag);
  if (sort === "featured") p.set("sort", "featured");
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

/** Horizontally scrollable topic pills plus the Latest / Featured sort switch. */
export async function TopicBar({ active, q, sort }: { active?: string; q?: string; sort: Sort }) {
  const tags = (await getTags()).filter((t) => t.post_count > 0);
  const pill = (isActive: boolean) =>
    cn(
      "shrink-0 snap-start rounded-full border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
      isActive ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
    );
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <nav
        aria-label="Filter by topic"
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <Link href={feedHref({ q, sort })} className={pill(!active)} aria-current={!active ? "page" : undefined}>
          All Stories
        </Link>
        {tags.map((t) => (
          <Link key={t.id} href={feedHref({ tag: t.slug, q, sort })} className={pill(active === t.slug)} aria-current={active === t.slug ? "page" : undefined}>
            {t.name}
          </Link>
        ))}
      </nav>
      <div role="group" aria-label="Sort stories" className="inline-flex shrink-0 self-start rounded-lg border bg-card p-0.5 text-sm sm:self-auto">
        {(["latest", "featured"] as const).map((s) => (
          <Link
            key={s}
            href={feedHref({ tag: active, q, sort: s })}
            aria-current={sort === s ? "true" : undefined}
            className={cn(
              "rounded-md px-3 py-1 font-medium transition-colors",
              sort === s ? "bg-muted text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s === "latest" ? "Latest" : "Featured"}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ q, tag, unavailable }: { q?: string; tag?: string; unavailable?: boolean }) {
  const Icon = unavailable ? ServerCrash : FileSearch;
  return (
    <div role="status" className="flex flex-col items-center rounded-3xl border border-dashed bg-card/50 px-6 py-20 text-center">
      <div className="mb-5 grid size-16 place-items-center rounded-2xl bg-muted ring-1 ring-border">
        <Icon className="size-7 text-muted-foreground" aria-hidden />
      </div>
      <h2 className="font-serif text-2xl font-semibold tracking-tight">
        {unavailable ? "We can’t load stories right now" : q || tag ? "No stories match your filter" : "No stories yet"}
      </h2>
      <p className="mt-2 max-w-sm text-muted-foreground">
        {unavailable
          ? "Something went wrong on our side. Please try again in a moment."
          : q || tag
            ? "Try a different word or topic, or clear your filters to see everything."
            : "Fresh stories land here as soon as they’re published. Check back soon."}
      </p>
      {(q || tag) && !unavailable && (
        <Button asChild variant="outline" className="mt-6">
          <Link href="/">
            <X aria-hidden /> Clear filters
          </Link>
        </Button>
      )}
    </div>
  );
}

export function PostGrid({ posts }: { posts: PostSummary[] }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post, i) => (
        <PostCard key={post.id} post={post} priority={i < 3} />
      ))}
    </div>
  );
}

/**
 * Home feed. On the unfiltered first page the lead story is promoted to a hero (the featured
 * story if one exists, otherwise the newest) and removed from the grid.
 */
export async function HomeFeed({ page, q, tag, sort }: { page: number; q?: string; tag?: string; sort: Sort }) {
  const showHero = page === 1 && !q && !tag;
  const [hero, data] = await Promise.all([
    showHero ? getPosts({ sort: "featured", pageSize: 1 }).then((r) => r.items[0]) : Promise.resolve(undefined),
    getPosts({ page, q, tag, sort, pageSize: 10 }),
  ]);
  const posts = hero ? data.items.filter((p) => p.id !== hero.id) : data.items;

  if (data.unavailable || (!hero && posts.length === 0)) return <EmptyState q={q} tag={tag} unavailable={data.unavailable} />;

  return (
    <div className="space-y-12">
      {hero && <FeaturedCard post={hero} />}
      {q && (
        <p className="text-sm text-muted-foreground">
          {data.total} {data.total === 1 ? "story" : "stories"} for “{q}” ·{" "}
          <Link href={feedHref({ tag, sort })} className="underline underline-offset-4 hover:text-foreground">
            Clear search
          </Link>
        </p>
      )}
      {posts.length > 0 && <PostGrid posts={posts} />}
      <Pagination page={data.page} pages={data.pages} basePath="/" query={{ q, tag, sort: sort === "featured" ? "featured" : undefined }} />
    </div>
  );
}

export async function TagFeed({ page, tag }: { page: number; tag: string }) {
  const data = await getPosts({ page, tag, pageSize: 12 });
  if (data.unavailable || !data.items.length) return <EmptyState tag={tag} unavailable={data.unavailable} />;
  return (
    <div className="space-y-12">
      <PostGrid posts={data.items} />
      <Pagination page={data.page} pages={data.pages} basePath={`/tag/${tag}`} />
    </div>
  );
}

export function FeedSkeleton({ hero = true }: { hero?: boolean }) {
  return (
    <div className="space-y-12" aria-busy="true" aria-label="Loading stories">
      {hero && (
        <div className="grid overflow-hidden rounded-3xl border bg-card lg:grid-cols-[1fr_1.1fr]">
          <div className="order-2 space-y-4 p-6 sm:p-10 lg:order-1 lg:p-12">
            <Skeleton className="h-5 w-40 rounded-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <div className="flex items-center gap-3 pt-3">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <Skeleton className="order-1 aspect-[16/10] rounded-none lg:order-2 lg:aspect-auto lg:min-h-[26rem]" />
        </div>
      )}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border bg-card">
            <Skeleton className="aspect-video rounded-none" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-4 w-24 rounded-full" />
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <div className="flex items-center gap-2 pt-3">
                <Skeleton className="size-7 rounded-full" />
                <Skeleton className="h-4 w-28" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
