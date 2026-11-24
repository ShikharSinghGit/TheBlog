import { format } from "date-fns";
import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";

import { Avatar } from "@/components/site/avatar";
import { ROLE_LABEL } from "@/lib/labels";
import type { PostSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export function formatDate(iso: string | null | undefined, pattern = "MMM d, yyyy"): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : format(d, pattern);
}

export function TopicPill({ tag, className }: { tag: PostSummary["tags"][number]; className?: string }) {
  return (
    <Link
      href={`/tag/${tag.slug}`}
      className={cn(
        "relative z-10 inline-flex items-center rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-medium text-brand transition-colors hover:bg-brand/15",
        className,
      )}
    >
      {tag.name}
    </Link>
  );
}

export function TagPills({ tags }: { tags: PostSummary["tags"] }) {
  if (!tags.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Topics">
      {tags.map((t) => (
        <li key={t.id}>
          <TopicPill tag={t} />
        </li>
      ))}
    </ul>
  );
}

export function RoleBadge({ role }: { role: PostSummary["author"]["role"] }) {
  return (
    <span className="rounded border bg-muted px-1.5 py-px font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{ROLE_LABEL[role]}</span>
  );
}

export function Meta({ post, className }: { post: Pick<PostSummary, "published_at" | "reading_time_minutes">; className?: string }) {
  return (
    <p className={cn("font-mono text-xs text-muted-foreground", className)}>
      <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
      <span aria-hidden> · </span>
      {post.reading_time_minutes} min read
    </p>
  );
}

/** Used when a story has no cover image, so grids keep a consistent rhythm. */
function CoverFallback({ title }: { title: string }) {
  return (
    <div className="grid size-full place-items-center bg-gradient-to-br from-brand/20 via-muted to-muted p-6">
      <span aria-hidden className="line-clamp-2 text-center font-serif text-2xl font-semibold text-foreground/30">
        {title}
      </span>
    </div>
  );
}

function Cover({ post, className, priority = false }: { post: PostSummary; className?: string; priority?: boolean }) {
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {post.cover_image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote cover images (R2 / Unsplash) are already optimized
        <img
          src={post.cover_image_url}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : (
        <CoverFallback title={post.title} />
      )}
    </div>
  );
}

/** Grid card: 16:9 cover, topic + reading time, 2-line title, 3-line excerpt, author footer. */
export function PostCard({ post, priority = false }: { post: PostSummary; priority?: boolean }) {
  const topic = post.tags[0];
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-card-hover focus-within:ring-2 focus-within:ring-ring">
      <Cover post={post} priority={priority} className="aspect-video border-b" />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          {topic ? <TopicPill tag={topic} /> : <span />}
          <span className="font-mono text-xs text-muted-foreground">{post.reading_time_minutes} min read</span>
        </div>
        <h3 className="line-clamp-2 font-serif text-xl leading-snug font-semibold tracking-tight text-balance">
          {/* Stretched link: the whole card is clickable while topic pills stay independently clickable. */}
          <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {post.title}
          </Link>
        </h3>
        {post.excerpt && <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{post.excerpt}</p>}
        <footer className="mt-auto flex items-center gap-2.5 pt-3">
          <Avatar name={post.author.display_name} src={post.author.avatar_url} size={28} />
          <span className="min-w-0 truncate text-sm font-medium">{post.author.display_name}</span>
          <time dateTime={post.published_at} className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
            {formatDate(post.published_at, "MMM d")}
          </time>
        </footer>
      </div>
    </article>
  );
}

/** Spacious two-column hero for the lead story. */
export function FeaturedCard({ post }: { post: PostSummary }) {
  return (
    <article className="group relative grid overflow-hidden rounded-3xl border bg-card shadow-card transition-shadow duration-300 hover:shadow-card-hover lg:grid-cols-[1fr_1.1fr]">
      <div className="order-2 flex flex-col justify-center gap-5 p-6 sm:p-10 lg:order-1 lg:p-12">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-0.5 text-xs font-medium text-background">
            <Sparkles className="size-3" aria-hidden /> Featured
          </span>
          {post.tags[0] && <TopicPill tag={post.tags[0]} />}
          <span className="font-mono text-xs text-muted-foreground">{post.reading_time_minutes} min read</span>
        </div>
        <h2 className="font-serif text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && <p className="line-clamp-4 text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">{post.excerpt}</p>}
        <div className="flex items-center gap-3 pt-1">
          <Avatar name={post.author.display_name} src={post.author.avatar_url} size={40} />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
              {post.author.display_name} <RoleBadge role={post.author.role} />
            </p>
            <time dateTime={post.published_at} className="font-mono text-xs text-muted-foreground">
              {formatDate(post.published_at, "MMMM d, yyyy")}
            </time>
          </div>
          <span className="ml-auto hidden items-center gap-1 text-sm font-medium text-brand sm:inline-flex">
            Read story <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </span>
        </div>
      </div>
      <Cover post={post} priority className="order-1 aspect-[16/10] lg:order-2 lg:aspect-auto lg:min-h-[26rem]" />
    </article>
  );
}
