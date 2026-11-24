"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ChevronLeft, ChevronRight, ImageIcon, Link2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { isEditor, useStudioUser } from "@/components/studio/providers";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api/client";
import type { Paginated } from "@/lib/types";

interface MediaItem {
  key: string;
  url: string;
  filename: string;
  content_type: string;
  size: number;
  created_at: string;
  uploader: { display_name: string } | null;
}

function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function MediaLibrary() {
  const user = useStudioUser();
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["media", page],
    queryFn: ({ signal }) => api<Paginated<MediaItem>>(`/media?page=${page}&page_size=24`, { signal }),
    placeholderData: keepPreviousData,
  });

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Image URL copied");
    } catch {
      toast.error("Couldn’t copy the URL");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Media Library</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isEditor(user) ? "Images uploaded by everyone on the team." : "Images you’ve uploaded."} Drop new ones straight into a story or its cover.
        </p>
      </div>

      {isError && <p className="text-destructive">We couldn’t load the library. {errorMessage(error)}</p>}

      {isPending && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/3] rounded-xl" />
          ))}
        </div>
      )}

      {data?.items.length === 0 && (
        <div className="flex flex-col items-center rounded-3xl border border-dashed bg-card/50 px-6 py-20 text-center">
          <div className="mb-5 grid size-16 place-items-center rounded-2xl bg-muted ring-1 ring-border">
            <ImageIcon className="size-7 text-muted-foreground" aria-hidden />
          </div>
          <h2 className="font-serif text-2xl font-semibold">No images yet</h2>
          <p className="mt-2 max-w-sm text-muted-foreground">Add an image in the editor or set a cover, and it will show up here.</p>
        </div>
      )}

      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {data?.items.map((m) => (
          <li key={m.key} className="group overflow-hidden rounded-xl border bg-card shadow-card">
            <div className="relative aspect-[4/3] bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- remote R2 image */}
              <img src={m.url} alt={m.filename} loading="lazy" className="size-full object-cover" />
              <Button variant="secondary" size="sm" onClick={() => copy(m.url)} className="absolute right-2 bottom-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <Link2 aria-hidden /> Copy URL
              </Button>
            </div>
            <div className="space-y-0.5 p-3">
              <p className="truncate text-sm font-medium" title={m.filename}>
                {m.filename}
              </p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {formatBytes(m.size)} · {m.uploader?.display_name ?? "Unknown"} · {formatDistanceToNow(new Date(m.created_at), { addSuffix: true })}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground">
            Page {data.page} of {data.pages}
          </span>
          <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon-sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}
