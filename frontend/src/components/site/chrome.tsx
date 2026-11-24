import { Rss } from "lucide-react";
import Link from "next/link";

import { NewsletterForm } from "@/components/site/newsletter-form";
import { SearchCommand } from "@/components/site/search-command";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { UserMenu } from "@/components/site/user-menu";
import { getTags } from "@/lib/api/public";
import { siteConfig } from "@/lib/site";
import { currentYear } from "@/lib/year";

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`group inline-flex items-center gap-2 ${className}`} aria-label={`${siteConfig.name} home`}>
      <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-foreground font-serif text-base leading-none font-semibold text-background">
        {siteConfig.name.charAt(0)}
      </span>
      <span className="font-serif text-xl font-semibold tracking-tight">{siteConfig.name}</span>
    </Link>
  );
}

export async function SiteHeader() {
  const tags = (await getTags()).filter((t) => t.post_count > 0).slice(0, 4);
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur-md supports-[not(backdrop-filter:blur(1px))]:bg-background/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Wordmark />
        <nav aria-label="Topics" className="ml-4 hidden items-center gap-1 lg:flex">
          {tags.map((t) => (
            <Link key={t.id} href={`/tag/${t.slug}`} className="rounded-full px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              {t.name}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <SearchCommand />
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const topics = (await getTags()).filter((t) => t.post_count > 0).slice(0, 6);
  const year = await currentYear();
  const link = "text-muted-foreground transition-colors hover:text-foreground";
  return (
    <footer className="mt-24 border-t bg-card/50">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div className="space-y-5">
          <Wordmark />
          <p className="max-w-sm text-sm text-muted-foreground">{siteConfig.description} One thoughtful long read in your inbox whenever we publish.</p>
          <NewsletterForm />
        </div>
        <nav aria-label="Popular topics" className="space-y-3 text-sm">
          <h2 className="font-mono text-xs tracking-wider text-foreground uppercase">Popular topics</h2>
          <ul className="space-y-2">
            {topics.map((t) => (
              <li key={t.id}>
                <Link href={`/tag/${t.slug}`} className={link}>
                  {t.name}
                </Link>
              </li>
            ))}
            {topics.length === 0 && <li className="text-muted-foreground">Topics appear as stories are published.</li>}
          </ul>
        </nav>
        <nav aria-label="Explore" className="space-y-3 text-sm">
          <h2 className="font-mono text-xs tracking-wider text-foreground uppercase">Explore</h2>
          <ul className="space-y-2">
            <li><Link href="/" className={link}>All stories</Link></li>
            <li>
              <a href="/feed.xml" className={`${link} inline-flex items-center gap-1.5`}>
                <Rss className="size-3.5" aria-hidden /> RSS feed
              </a>
            </li>
            <li><a href="/sitemap.xml" className={link}>Sitemap</a></li>
          </ul>
        </nav>
        <nav aria-label="Account" className="space-y-3 text-sm">
          <h2 className="font-mono text-xs tracking-wider text-foreground uppercase">Write with us</h2>
          <ul className="space-y-2">
            <li><Link href="/signup" className={link}>Create an account</Link></li>
            <li><Link href="/login" className={link}>Sign in</Link></li>
            <li><Link href="/studio" prefetch={false} className={link}>Studio</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            © {year} {siteConfig.name}. All rights reserved.
          </p>
          <p className="font-mono">Built with care · Hosted for free</p>
        </div>
      </div>
    </footer>
  );
}
