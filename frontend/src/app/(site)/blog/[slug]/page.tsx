import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { Article } from "@/components/site/article";
import { getPost, getRelatedPosts, getSitemapEntries, getSlugRedirect } from "@/lib/api/public";
import { absoluteUrl, siteConfig } from "@/lib/site";

// The whole route must be static (ISR via `use cache`). For a slug not prerendered at build
// time, the first request waits for the complete render instead of streaming an App Shell,
// which is what lets a moved slug answer with a real HTTP 308 and an unknown one with a 404.
export const ensureStatic = "navigation";

const PLACEHOLDER = "__placeholder__";

export async function generateStaticParams() {
  const entries = await getSitemapEntries();
  const params = entries.slice(0, 50).map((e) => ({ slug: e.slug }));
  // Cache Components requires at least one param; the placeholder renders as a 404.
  return params.length ? params : [{ slug: PLACEHOLDER }];
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = slug === PLACEHOLDER ? null : await getPost(slug);
  if (!post) return { title: "Not found", robots: { index: false } };

  const title = post.seo_title || post.title;
  const description = post.seo_description || post.excerpt || undefined;
  const url = `/blog/${post.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    authors: [{ name: post.author.display_name }],
    keywords: post.tags.map((t) => t.name),
    openGraph: {
      type: "article",
      url,
      title,
      description,
      siteName: siteConfig.name,
      publishedTime: post.published_at,
      modifiedTime: post.updated_at,
      authors: [post.author.display_name],
      tags: post.tags.map((t) => t.name),
      images: post.cover_image_url ? [{ url: post.cover_image_url }] : undefined,
    },
    twitter: {
      card: post.cover_image_url ? "summary_large_image" : "summary",
      title,
      description,
      images: post.cover_image_url ? [post.cover_image_url] : undefined,
    },
  };
}

export default async function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  if (slug === PLACEHOLDER) notFound();

  const post = await getPost(slug);
  if (!post) {
    const current = await getSlugRedirect(slug);
    if (current && current !== slug) permanentRedirect(`/blog/${current}`);
    notFound();
  }

  const related = await getRelatedPosts(
    post.slug,
    post.tags.map((t) => t.slug),
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.seo_title || post.title,
    description: post.seo_description || post.excerpt || undefined,
    image: post.cover_image_url ? [post.cover_image_url] : undefined,
    datePublished: post.published_at,
    dateModified: post.updated_at,
    author: { "@type": "Person", name: post.author.display_name },
    publisher: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
    mainEntityOfPage: { "@type": "WebPage", "@id": absoluteUrl(`/blog/${post.slug}`) },
    keywords: post.tags.map((t) => t.name).join(", ") || undefined,
  };

  return (
    <>
      <script
        type="application/ld+json"
        // Escape `<` so post content can never close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Article post={post} related={related} />
    </>
  );
}
