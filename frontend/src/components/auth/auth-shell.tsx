import { PenLine } from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/components/site/theme-toggle";
import { siteConfig } from "@/lib/site";
import { currentYear } from "@/lib/year";

export async function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const year = await currentYear();
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#0c0c10] text-zinc-100 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div aria-hidden className="pointer-events-none absolute -top-40 -left-32 size-[34rem] rounded-full bg-indigo-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -right-24 bottom-0 size-[28rem] rounded-full bg-fuchsia-500/15 blur-3xl" />
        <Link href="/" className="relative font-serif text-2xl font-semibold tracking-tight">
          {siteConfig.name}
        </Link>
        <figure className="relative max-w-md space-y-5">
          <PenLine className="size-7 text-indigo-300" aria-hidden />
          <blockquote className="font-serif text-3xl leading-snug font-medium text-balance">
            “Good writing is clear thinking made visible.”
          </blockquote>
          <figcaption className="text-sm text-zinc-400">Write, edit and publish long-form stories, all in one calm place.</figcaption>
        </figure>
        <p className="relative text-xs text-zinc-500">
          © {year} {siteConfig.name}
        </p>
      </aside>

      <main className="flex flex-col bg-background">
        <div className="flex items-center justify-between px-6 py-5 sm:px-10">
          <Link href="/" className="font-serif text-lg font-semibold tracking-tight lg:invisible">
            {siteConfig.name}
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16 sm:px-10">
          <div className="w-full max-w-sm">
            <div className="mb-8 space-y-2">
              <h1 className="font-serif text-3xl font-semibold tracking-tight">{title}</h1>
              <p className="text-muted-foreground">{subtitle}</p>
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
