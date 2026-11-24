import { Suspense } from "react";

import { FeedSkeleton, HomeFeed, TopicBar, firstParam, pageParam, sortParam } from "@/components/site/feed";
import { siteConfig } from "@/lib/site";

async function Home({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const sp = await searchParams;
  const q = firstParam(sp.q);
  const tag = firstParam(sp.tag);
  const sort = sortParam(sp.sort);
  const page = pageParam(sp.page);

  return (
    <div className="space-y-10">
      <TopicBar active={tag} q={q} sort={sort} />
      <HomeFeed page={page} q={q} tag={tag} sort={sort} />
    </div>
  );
}

export default function HomePage(props: PageProps<"/">) {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 pb-4 sm:px-6 sm:pt-14 lg:px-8">
      <header className="mb-10 max-w-2xl space-y-3 sm:mb-12">
        <p className="font-mono text-xs tracking-widest text-brand uppercase">The publication</p>
        <h1 className="font-serif text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
          Stories on building software, thoughtfully.
        </h1>
        <p className="text-lg text-muted-foreground text-pretty">{siteConfig.description}</p>
      </header>
      <Suspense fallback={<FeedSkeleton />}>
        <Home searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
