"use client";

import { ListTree } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export interface TocEntry {
  id: string;
  text: string;
  level: 2 | 3;
}

/** Highlights the heading currently being read using an IntersectionObserver. */
function useActiveHeading(ids: string[]): string | undefined {
  const [active, setActive] = useState<string | undefined>(ids[0]);

  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => e !== null);
    if (!els.length) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        // Prefer the first heading (document order) inside the reading band; otherwise keep the last one.
        const current = els.find((el) => visible.has(el.id));
        if (current) setActive(current.id);
      },
      { rootMargin: "-88px 0px -65% 0px", threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [ids]);

  return active;
}

function List({ items, active, onNavigate }: { items: TocEntry[]; active?: string; onNavigate?: () => void }) {
  return (
    <ol className="space-y-0.5 border-l">
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={onNavigate}
              aria-current={isActive ? "location" : undefined}
              className={cn(
                "-ml-px block border-l-2 py-1.5 pr-2 text-sm leading-snug transition-colors",
                item.level === 3 ? "pl-7" : "pl-4",
                isActive ? "border-brand font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.text}
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/** Sticky sidebar on wide screens, collapsible block above the article on small ones. */
export function TableOfContents({ items }: { items: TocEntry[] }) {
  const ids = items.map((i) => i.id);
  const active = useActiveHeading(ids);
  if (items.length < 2) return null;

  return (
    <>
      <nav aria-label="Table of contents" className="hidden xl:block">
        <p className="mb-3 flex items-center gap-2 font-mono text-xs tracking-wider text-muted-foreground uppercase">
          <ListTree className="size-3.5" aria-hidden /> On this page
        </p>
        <List items={items} active={active} />
      </nav>
      <details className="rounded-xl border bg-card px-4 py-3 xl:hidden">
        <summary className="cursor-pointer font-mono text-xs tracking-wider text-muted-foreground uppercase">In this story</summary>
        <div className="mt-3">
          <List items={items} active={active} />
        </div>
      </details>
    </>
  );
}
