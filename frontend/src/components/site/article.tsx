import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { Avatar } from "@/components/site/avatar";
import { CodeCopyEnhancer } from "@/components/site/code-copy";
import { PostCard, RoleBadge, TagPills, TopicPill, formatDate } from "@/components/site/post-card";
import { ReadingProgress } from "@/components/site/reading-progress";
import { ShareButtons } from "@/components/site/share-buttons";
import { TableOfContents } from "@/components/site/table-of-contents";
import { prepareArticleHtml } from "@/lib/sanitize";
import type { PostPublic, PostSummary } from "@/lib/types";

const BODY_ID = "article-body";
const ARTICLE_ID = "article";

function Breadcrumbs({ post }: { post: PostPublic }) {
  const topic = post.tags[0];
  return (
    <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-sm text-muted-foreground">
      <Link href="/" className="hover:text-foreground">
        Home
      </Link>
      {topic && (
        <>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden />
          <Link href={`/tag/${topic.slug}`} className="hover:text-foreground">
            {topic.name}
          </Link>
        </>
      )}
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      <span aria-current="page" className="min-w-0 truncate text-foreground/80">
        {post.title}
      </span>
    </nav>
  );
}

function AuthorCard({ post }: { post: PostPublic }) {
  const { author } = post;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4 border-y py-5">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <Avatar name={author.display_name} src={author.avatar_url} size={48} />
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
            {author.display_name} <RoleBadge role={author.role} />
          </p>
          {author.bio && <p className="line-clamp-1 text-sm text-muted-foreground">{author.bio}</p>}
          <p className="font-mono text-xs text-muted-foreground">
            <time dateTime={post.published_at}>{formatDate(post.published_at, "MMMM d, yyyy")}</time>
            <span aria-hidden> · </span>
            {post.reading_time_minutes} min read
          </p>
        </div>
      </div>
      <ShareButtons title={post.title} path={`/blog/${post.slug}`} />
    </div>
  );
}

function AuthorBio({ post }: { post: PostPublic }) {
  const { author } = post;
  return (
    <section aria-labelledby="author-heading" className="flex flex-col gap-5 rounded-2xl border bg-card p-6 shadow-card sm:flex-row sm:items-start">
      <Avatar name={author.display_name} src={author.avatar_url} size={64} />
      <div className="space-y-2">
        <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Written by</p>
        <h2 id="author-heading" className="flex flex-wrap items-center gap-x-3 gap-y-1 font-serif text-xl font-semibold">
          {author.display_name} <RoleBadge role={author.role} />
        </h2>
        {author.bio && <p className="text-muted-foreground">{author.bio}</p>}
      </div>
    </section>
  );
}

export async function Article({ post, banner, related }: { post: PostPublic; banner?: React.ReactNode; related?: PostSummary[] }) {
  const { html, toc } = await prepareArticleHtml(post.content_html);

  return (
    <>
      <ReadingProgress targetId={ARTICLE_ID} />
      <article id={ARTICLE_ID} className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {banner}
        <header className="mx-auto max-w-3xl space-y-6">
          <Breadcrumbs post={post} />
          {post.tags[0] && <TopicPill tag={post.tags[0]} className="px-3 py-1 text-sm" />}
          <h1 className="font-serif text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">{post.title}</h1>
          {post.excerpt && <p className="font-serif text-xl leading-relaxed text-pretty text-muted-foreground sm:text-2xl">{post.excerpt}</p>}
          <AuthorCard post={post} />
        </header>

        {post.cover_image_url && (
          <figure className="mx-auto mt-10 max-w-5xl">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote cover image is already optimized */}
            <img
              src={post.cover_image_url}
              alt=""
              fetchPriority="high"
              className="aspect-[2/1] w-full rounded-2xl border object-cover shadow-card"
            />
          </figure>
        )}

        <div className="mt-12 grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,68ch)_minmax(0,1fr)] xl:gap-12">
          <div className="xl:hidden">
            <TableOfContents items={toc} />
          </div>
          <div
            id={BODY_ID}
            className="article-body prose prose-lg mx-auto w-full max-w-[68ch] prose-neutral xl:col-start-2 dark:prose-invert prose-headings:text-foreground"
            // Sanitized with DOMPurify in prepareArticleHtml (and with nh3 on write in FastAPI).
            dangerouslySetInnerHTML={{ __html: html }}
          />
          {toc.length >= 2 && (
            <aside className="hidden xl:col-start-3 xl:row-start-1 xl:block">
              <div className="sticky top-24 max-w-56">
                <TableOfContents items={toc} />
              </div>
            </aside>
          )}
        </div>
        <CodeCopyEnhancer rootId={BODY_ID} />

        <footer className="mx-auto mt-16 max-w-3xl space-y-8">
          <TagPills tags={post.tags} />
          <AuthorBio post={post} />
        </footer>
      </article>

      {related && related.length > 0 && (
        <section aria-labelledby="related-heading" className="border-t bg-card/40">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <h2 id="related-heading" className="mb-8 font-serif text-3xl font-semibold tracking-tight">
              More from this publication
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
