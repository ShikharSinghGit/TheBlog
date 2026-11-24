"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Link2, Loader2, MoreHorizontal, PencilLine, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/site/avatar";
import { isEditor, useStudioUser } from "@/components/studio/providers";
import { StatusBadge } from "@/components/studio/status-badge";
import { PLACEHOLDER_TITLE, useCreateStory } from "@/components/studio/use-create-story";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api/client";
import { openPreviewTab } from "@/lib/preview";
import { POST_STATUSES, type Paginated, type PostStatus, type StudioPostSummary, type UserOut } from "@/lib/types";

const PAGE_SIZE = 20;

const HEADINGS: Record<string, { title: string; blurb: string }> = {
  ALL: { title: "All Stories", blurb: "Everything you’re working on, in one place." },
  DRAFT: { title: "Drafts", blurb: "Stories still taking shape." },
  IN_REVIEW: { title: "In Review", blurb: "Waiting on an editor’s eyes." },
  SCHEDULED: { title: "Scheduled", blurb: "Set to go live at a future time." },
  PUBLISHED: { title: "Published", blurb: "Live on the site right now." },
  ARCHIVED: { title: "Archived", blurb: "Retired stories, kept for the record." },
};

function canDelete(user: UserOut, post: StudioPostSummary): boolean {
  if (isEditor(user)) return true;
  return post.author.id === user.id && (post.status === "DRAFT" || post.status === "IN_REVIEW");
}

function isPostStatus(v: string | null): v is PostStatus {
  return v !== null && (POST_STATUSES as string[]).includes(v);
}

export function PostsTable() {
  const user = useStudioUser();
  const queryClient = useQueryClient();
  const create = useCreateStory();
  const params = useSearchParams();
  const statusParam = params.get("status");
  const status = isPostStatus(statusParam) ? statusParam : null;
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const filterKey = `${status}|${q}`;
  // Reset to page 1 whenever the filter changes (derived during render, no effect needed).
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: filterKey, page: p });
  const [toDelete, setToDelete] = useState<StudioPostSummary | null>(null);

  const query = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
  if (status) query.set("status", status);
  if (q) query.set("q", q);

  const { data, isPending, isError, error, isFetching } = useQuery({
    queryKey: ["studio-posts", { page, status, q }],
    queryFn: ({ signal }) => api<Paginated<StudioPostSummary>>(`/studio/posts?${query}`, { signal }),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/studio/posts/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Story deleted");
      queryClient.invalidateQueries({ queryKey: ["studio-posts"] });
    },
    onError: (err) => toast.error(`We couldn’t delete that story: ${errorMessage(err)}`),
    onSettled: () => setToDelete(null),
  });

  async function copyLiveLink(post: StudioPostSummary) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/blog/${post.slug}`);
      toast.success("Live link copied");
    } catch {
      toast.error("Couldn’t copy the link");
    }
  }

  const heading = HEADINGS[status ?? "ALL"];
  const isFiltered = status !== null || q !== "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">{heading.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {heading.blurb} {!isEditor(user) && "You’re seeing your own stories."}
          </p>
        </div>
        <Button onClick={() => create.mutate()} disabled={create.isPending}>
          {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} New Story
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" aria-label="Search stories" placeholder="Search your stories…" className="h-10 bg-card pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>Story</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="hidden lg:table-cell">Author</TableHead>
              <TableHead className="hidden text-right md:table-cell">Words</TableHead>
              <TableHead className="hidden sm:table-cell">Last updated</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody aria-busy={isFetching}>
            {isPending &&
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-12 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {isError && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-destructive">
                  We couldn’t load your stories. {errorMessage(error)}
                </TableCell>
              </TableRow>
            )}
            {data?.items.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="py-16 text-center">
                  <p className="font-serif text-xl font-semibold">{isFiltered ? "No stories match your filter" : "Your first story is one click away"}</p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                    {isFiltered ? "Try a different search, or look under All Stories." : "Start with a rough idea. Autosave keeps every draft safe while you write."}
                  </p>
                  {!isFiltered && (
                    <Button className="mt-5" onClick={() => create.mutate()} disabled={create.isPending}>
                      <Plus aria-hidden /> Start writing
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )}
            {data?.items.map((post) => (
              <TableRow key={post.id}>
                <TableCell className="w-full max-w-0 sm:w-auto sm:max-w-96">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-16 shrink-0 overflow-hidden rounded-md border bg-muted">
                      {post.cover_image_url && (
                        // eslint-disable-next-line @next/next/no-img-element -- remote thumbnail
                        <img src={post.cover_image_url} alt="" loading="lazy" className="size-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link href={`/studio/posts/${post.id}`} className={`block truncate font-medium hover:underline ${post.title === PLACEHOLDER_TITLE ? "text-muted-foreground italic" : ""}`}>
                        {post.title || PLACEHOLDER_TITLE}
                      </Link>
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {post.tags.length ? post.tags.map((t) => t.name).join(" · ") : `/${post.slug}`}
                      </span>
                      {/* On phones the Status column is hidden, so the pill lives under the title. */}
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
                        <StatusBadge status={post.status} />
                        <time dateTime={post.updated_at} className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(post.updated_at), { addSuffix: true })}
                        </time>
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <StatusBadge status={post.status} />
                  {post.status === "SCHEDULED" && post.scheduled_at && (
                    <span className="mt-1 block font-mono text-[11px] text-muted-foreground">{new Date(post.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                  )}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <span className="flex items-center gap-2 text-sm">
                    <Avatar name={post.author.display_name} src={post.author.avatar_url} size={24} />
                    {post.author.display_name}
                  </span>
                </TableCell>
                <TableCell className="hidden text-right font-mono text-sm text-muted-foreground tabular-nums md:table-cell">{post.word_count.toLocaleString()}</TableCell>
                <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground sm:table-cell">
                  <time dateTime={post.updated_at} title={new Date(post.updated_at).toLocaleString()}>
                    Updated {formatDistanceToNow(new Date(post.updated_at), { addSuffix: true })}
                  </time>
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${post.title}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem asChild>
                        <Link href={`/studio/posts/${post.id}`}>
                          <PencilLine aria-hidden /> Edit
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void openPreviewTab(post.id)}>
                        <Eye aria-hidden /> Preview
                      </DropdownMenuItem>
                      {post.status === "PUBLISHED" && (
                        <>
                          <DropdownMenuItem onSelect={() => void copyLiveLink(post)}>
                            <Link2 aria-hidden /> Copy Live Link
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer">
                              <ExternalLink aria-hidden /> View on site
                            </a>
                          </DropdownMenuItem>
                        </>
                      )}
                      {canDelete(user, post) && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(post)}>
                            <Trash2 aria-hidden /> Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground">
            Page {data.page} of {data.pages} · {data.total} stories
          </span>
          <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)} aria-label="Next page">
            <ChevronRight />
          </Button>
        </div>
      )}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{toDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>This permanently removes the story and its revision history. You can’t undo this.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep story</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (toDelete) remove.mutate(toDelete.id);
              }}
            >
              {remove.isPending && <Loader2 className="animate-spin" aria-hidden />} Delete story
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
