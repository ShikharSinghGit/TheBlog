import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FeedSkeleton, TagFeed, pageParam } from "@/components/site/feed";
import { getTag, getTags } from "@/lib/api/public";

const PLACEHOLDER = "__placeholder__";

export async function generateStaticParams() {
  const tags = (await getTags()).filter((t) => t.post_count > 0).slice(0, 50);
  return tags.length ? tags.map((t) => ({ tag: t.slug })) : [{ tag: PLACEHOLDER }];
}

export async function generateMetadata({ params }: PageProps<"/tag/[tag]">): Promise<Metadata> {
  const { tag: slug } = await params;
  const tag = slug === PLACEHOLDER ? null : await getTag(slug);
  if (!tag) return { title: "Tag not found", robots: { index: false } };
  return {
    title: tag.name,
    description: `Stories about ${tag.name}.`,
    alternates: { canonical: `/tag/${tag.slug}` },
    openGraph: { title: tag.name, url: `/tag/${tag.slug}` },
  };
}

async function TagPosts({ tag, searchParams }: { tag: string; searchParams: PageProps<"/tag/[tag]">["searchParams"] }) {
  const page = pageParam((await searchParams).page);
  return <TagFeed page={page} tag={tag} />;
}

export default async function TagPage({ params, searchParams }: PageProps<"/tag/[tag]">) {
  const { tag: slug } = await params;
  const tag = slug === PLACEHOLDER ? null : await getTag(slug);
  if (!tag) notFound();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <header className="mb-10 max-w-2xl space-y-3">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" aria-hidden /> All stories
        </Link>
        <p className="font-mono text-xs tracking-widest text-brand uppercase">Topic</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">{tag.name}</h1>
        <p className="font-mono text-sm text-muted-foreground">
          {tag.post_count} {tag.post_count === 1 ? "story" : "stories"}
        </p>
      </header>
      <Suspense fallback={<FeedSkeleton hero={false} />}>
        <TagPosts tag={tag.slug} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
