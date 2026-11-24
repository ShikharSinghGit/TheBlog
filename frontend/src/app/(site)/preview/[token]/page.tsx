import { Eye } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Article } from "@/components/site/article";
import { Skeleton } from "@/components/ui/skeleton";
import { getPreview } from "@/lib/api/public";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

async function Preview({ params }: Pick<PageProps<"/preview/[token]">, "params">) {
  const { token } = await params;
  const post = await getPreview(token);
  if (!post) notFound();

  return (
    <Article
      post={post}
      banner={
        <div role="note" className="mx-auto mb-10 flex max-w-3xl items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <Eye className="size-4 shrink-0" aria-hidden />
          <span>
            You’re previewing a {post.status ? post.status.replace("_", " ").toLowerCase() : "draft"} story. Only people with this link can see it, and the link expires soon.
          </span>
        </div>
      }
    />
  );
}

export default function PreviewPage(props: PageProps<"/preview/[token]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-4 py-16">
          <div className="space-y-4" aria-busy="true" aria-label="Loading preview">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      }
    >
      <Preview params={props.params} />
    </Suspense>
  );
}
