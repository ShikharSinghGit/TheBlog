"use client";

import { ArrowRight, FileText, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Hit {
  slug: string;
  title: string;
  excerpt: string | null;
  tags: string[];
  author: string;
}

export function SearchCommand() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Global Cmd/Ctrl+K toggle.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Debounced search; an empty query lists the latest stories.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: controller.signal });
        const data = (await res.json()) as { items: Hit[] };
        setHits(data.items);
        setActive(0);
      } catch {
        /* aborted or offline: keep previous results */
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, open]);

  const go = useCallback(
    (hit: Hit) => {
      setOpen(false);
      router.push(`/blog/${hit.slug}`);
    },
    [router],
  );

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && hits[active]) {
      e.preventDefault();
      go(hits[active]);
    }
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search stories"
        className="group inline-flex h-9 items-center gap-2 rounded-lg border bg-card/60 px-2.5 text-sm text-muted-foreground shadow-card transition-colors hover:text-foreground sm:w-56 sm:justify-between"
      >
        <span className="inline-flex items-center gap-2">
          <Search className="size-4" aria-hidden />
          <span className="hidden sm:inline">Search stories…</span>
        </span>
        <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] sm:inline">⌘K</kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" onKeyDown={onKeyDown}>
          <DialogTitle className="sr-only">Search stories</DialogTitle>
          <DialogDescription className="sr-only">Type to search published stories. Use the arrow keys and Enter to open one.</DialogDescription>
          <div className="flex items-center gap-3 border-b px-4">
            {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" aria-hidden />}
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search stories, topics and authors…"
              aria-label="Search stories"
              className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">ESC</kbd>
          </div>
          <ul ref={listRef} role="listbox" aria-label="Results" className="max-h-96 overflow-y-auto p-2">
            {!loading && hits.length === 0 && (
              <li className="px-4 py-10 text-center text-sm text-muted-foreground">
                <FileText className="mx-auto mb-3 size-8 opacity-40" aria-hidden />
                No stories match “{q}”. Try a different word.
              </li>
            )}
            {hits.map((hit, i) => (
              <li key={hit.slug} role="option" aria-selected={i === active} data-index={i}>
                <button
                  type="button"
                  onClick={() => go(hit)}
                  onMouseMove={() => setActive(i)}
                  className={cn("flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left", i === active && "bg-accent")}
                >
                  <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{hit.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {hit.author}
                      {hit.tags.length > 0 && ` · ${hit.tags.slice(0, 2).join(", ")}`}
                    </span>
                  </span>
                  {i === active && <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
