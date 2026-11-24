"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CalendarClock,
  Check,
  CircleDashed,
  Copy,
  Eye,
  History,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Rocket,
  Save,
  Send,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { SettingsPanel, type Draft, type SettingsTab } from "@/components/studio/editor/settings-panel";
import { RichTextEditor } from "@/components/studio/editor/rich-text-editor";
import { isEditor, useStudioUser } from "@/components/studio/providers";
import { StatusBadge } from "@/components/studio/status-badge";
import { PLACEHOLDER_TITLE } from "@/components/studio/use-create-story";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api, errorMessage } from "@/lib/api/client";
import { openPreviewTab } from "@/lib/preview";
import type { StudioPost, UserOut } from "@/lib/types";
import { cn } from "@/lib/utils";

const AUTOSAVE_DELAY_MS = 3000;

type SaveState = "saved" | "unsaved" | "saving" | "conflict" | "error";

function draftFrom(post: StudioPost): Draft {
  return {
    // Brand-new stories carry a placeholder title; show an empty headline field instead.
    title: post.title === PLACEHOLDER_TITLE ? "" : post.title,
    slug: post.slug,
    excerpt: post.excerpt ?? "",
    content_html: post.content_html,
    cover_image_url: post.cover_image_url ?? "",
    seo_title: post.seo_title ?? "",
    seo_description: post.seo_description ?? "",
    tag_ids: post.tags.map((t) => t.id),
    featured: post.featured,
  };
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function wordCount(html: string): number {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Serialize only the changed fields; empty optional strings become null. */
function patchBody(draft: Draft, fields: Iterable<keyof Draft>, slugIsAuto: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = draft[f];
    if (f === "slug") {
      const slug = slugify(v as string);
      if (slug) {
        body.slug = slug;
        // Derived from the headline (not typed by the writer): let the server pick a free variant on collision.
        if (slugIsAuto) body.slug_auto = true;
      }
    } else if (f === "title") {
      // An empty headline keeps the stored placeholder rather than failing validation.
      const title = (v as string).trim();
      if (title) body.title = title;
    } else if (f === "content_html" || f === "tag_ids" || f === "featured") {
      body[f] = v;
    } else {
      body[f] = (v as string).trim() === "" ? null : (v as string).trim();
    }
  }
  return body;
}

function canEditPost(user: UserOut, post: StudioPost): boolean {
  if (isEditor(user)) return true;
  return post.author.id === user.id && (post.status === "DRAFT" || post.status === "IN_REVIEW");
}

function SaveIndicator({ state, autosave }: { state: SaveState; autosave: boolean }) {
  const map: Record<SaveState, { icon: React.ReactNode; text: string; className: string }> = {
    saved: { icon: <Check className="size-3.5" />, text: "All changes saved", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    unsaved: {
      icon: <CircleDashed className="size-3.5" />,
      text: autosave ? "Unsaved changes" : "Unsaved · click Update Story",
      className: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
    },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" />, text: "Saving draft…", className: "bg-muted text-muted-foreground" },
    conflict: { icon: <AlertTriangle className="size-3.5" />, text: "Version conflict", className: "bg-destructive/10 text-destructive" },
    error: { icon: <AlertTriangle className="size-3.5" />, text: "Couldn’t save · will retry", className: "bg-destructive/10 text-destructive" },
  };
  const s = map[state];
  return (
    <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap", s.className)}>
      {s.icon}
      <span className="max-sm:sr-only">{s.text}</span>
    </span>
  );
}

export function PostEditor({ postId }: { postId: string }) {
  const query = useQuery({
    queryKey: ["studio-post", postId],
    queryFn: ({ signal }) => api<StudioPost>(`/studio/posts/${postId}`, { signal }),
    staleTime: Infinity,
    gcTime: 0,
  });

  if (query.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading your story">
        <div className="h-14 border-b" />
        <div className="mx-auto max-w-3xl space-y-5 px-4 pt-16 sm:px-6">
          <Skeleton className="h-12 w-4/5" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="mx-auto mt-24 max-w-md space-y-4 rounded-2xl border bg-card p-8 text-center shadow-card">
        <p className="font-serif text-xl font-semibold">We couldn’t open this story</p>
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
        <Button variant="outline" asChild>
          <Link href="/studio">Back to Stories</Link>
        </Button>
      </div>
    );
  }
  return <EditorWorkspace key={query.dataUpdatedAt} initial={query.data} onReload={() => query.refetch()} />;
}

function EditorWorkspace({ initial, onReload }: { initial: StudioPost; onReload: () => void }) {
  const user = useStudioUser();
  const queryClient = useQueryClient();

  const [post, setPost] = useState<StudioPost>(initial);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initial));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [contentKey, setContentKey] = useState(0);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [scheduleAt, setScheduleAt] = useState("");
  const [scheduleMin, setScheduleMin] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");

  const draftRef = useRef(draft);
  const versionRef = useRef(initial.version);
  const dirtyRef = useRef(new Set<keyof Draft>());
  const inflightRef = useRef<Promise<boolean> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictRef = useRef(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const slugTouchedRef = useRef(
    initial.published_at !== null || (initial.title !== PLACEHOLDER_TITLE && slugify(initial.title) !== initial.slug),
  );

  const editable = canEditPost(user, post) && saveState !== "conflict";
  const editor = isEditor(user);
  // Live stories are only updated on an explicit "Update Story" so half-finished edits never go public.
  const autosave = post.status !== "PUBLISHED" && post.status !== "SCHEDULED";
  const words = wordCount(draft.content_html);

  const applyServerPost = useCallback(
    (next: StudioPost, opts: { resetDraft?: boolean } = {}) => {
      versionRef.current = next.version;
      setPost(next);
      queryClient.invalidateQueries({ queryKey: ["studio-posts"] });
      if (opts.resetDraft) {
        const d = draftFrom(next);
        draftRef.current = d;
        dirtyRef.current.clear();
        setDraft(d);
        setContentKey((k) => k + 1);
        setSaveState("saved");
      } else if (!dirtyRef.current.has("slug") && next.slug !== draftRef.current.slug) {
        // Server normalizes / de-duplicates slugs.
        draftRef.current = { ...draftRef.current, slug: next.slug };
        setDraft(draftRef.current);
      }
    },
    [queryClient],
  );

  const markConflict = useCallback(() => {
    conflictRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    setSaveState("conflict");
    toast.error("This story was changed somewhere else", {
      description: "We paused autosave so nothing gets overwritten. Copy your changes, then load the latest version.",
      duration: 10_000,
    });
  }, []);

  const save = useCallback(
    async (manual: boolean): Promise<boolean> => {
      if (conflictRef.current) return false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (inflightRef.current) await inflightRef.current;
      if (conflictRef.current) return false;
      if (dirtyRef.current.size === 0 && !manual) return true;

      const fields = [...dirtyRef.current];
      dirtyRef.current = new Set();
      const body = {
        expected_version: versionRef.current,
        create_revision: manual,
        ...patchBody(draftRef.current, fields, !slugTouchedRef.current),
      };
      setSaveState("saving");

      const request = api<StudioPost>(`/studio/posts/${post.id}`, { method: "PATCH", body })
        .then((updated) => {
          applyServerPost(updated);
          setSaveState(dirtyRef.current.size ? "unsaved" : "saved");
          if (manual) toast.success(post.status === "PUBLISHED" ? "Story updated" : "Saved to drafts");
          return true;
        })
        .catch((err: unknown) => {
          for (const f of fields) dirtyRef.current.add(f);
          if (err instanceof ApiError && err.isConflict) {
            markConflict();
          } else {
            setSaveState("error");
            toast.error(`We couldn’t save your changes: ${errorMessage(err)}`);
          }
          return false;
        })
        .finally(() => {
          inflightRef.current = null;
        });
      inflightRef.current = request;
      return request;
    },
    [post.id, post.status, applyServerPost, markConflict],
  );

  const setField = useCallback(
    <K extends keyof Draft>(key: K, value: Draft[K]) => {
      let next: Draft = { ...draftRef.current, [key]: value };
      dirtyRef.current.add(key);
      if (key === "title" && !slugTouchedRef.current) {
        const auto = slugify(value as string);
        if (auto) {
          next = { ...next, slug: auto };
          dirtyRef.current.add("slug");
        }
      }
      draftRef.current = next;
      setDraft(next);
      if (conflictRef.current) return;
      setSaveState("unsaved");
      if (autosave) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void save(false), AUTOSAVE_DELAY_MS);
      }
    },
    [autosave, save],
  );

  // Cmd/Ctrl+S, warn before leaving with unsaved work, and clear timers on unmount.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save(true);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current.size > 0 || inflightRef.current) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [save]);

  async function runAction(name: string, path: string, extra: Record<string, unknown> = {}, success?: string) {
    if ((name === "publish" || name === "schedule" || name === "submit") && draftRef.current.title.trim() === "") {
      toast.error("Give your story a headline first", { description: "Readers see it on the homepage and in search results." });
      titleRef.current?.focus();
      return;
    }
    setBusyAction(name);
    try {
      if (!(await save(false))) return;
      const updated = await api<StudioPost>(`/studio/posts/${post.id}/${path}`, {
        method: "POST",
        body: { expected_version: versionRef.current, ...extra },
      });
      applyServerPost(updated);
      queryClient.invalidateQueries({ queryKey: ["revisions", post.id] });
      if (success) toast.success(success);
    } catch (err) {
      if (err instanceof ApiError && err.isConflict) markConflict();
      else toast.error(errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function openPreview() {
    setBusyAction("preview");
    try {
      await save(false);
      await openPreviewTab(post.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function copyLocalChanges() {
    try {
      await navigator.clipboard.writeText(draftRef.current.content_html);
      toast.success("Your version was copied to the clipboard as HTML");
    } catch {
      toast.error("We couldn’t reach the clipboard");
    }
  }

  function loadLatest() {
    if (dirtyRef.current.size > 0 && !window.confirm("Discard your unsaved changes and load the latest version?")) return;
    conflictRef.current = false;
    dirtyRef.current.clear();
    onReload();
  }

  function openSettings(tab: SettingsTab) {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }

  const isOwner = post.author.id === user.id;
  const status = post.status;
  const busy = busyAction !== null;

  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/studio">
              <ArrowLeft aria-hidden /> <span className="max-sm:sr-only">Back to Stories</span>
            </Link>
          </Button>
          <span className="hidden md:inline-flex">
            <StatusBadge status={status} />
          </span>
          <SaveIndicator state={saveState} autosave={autosave} />
          {status === "SCHEDULED" && post.scheduled_at && (
            <span className="hidden font-mono text-xs text-muted-foreground lg:inline">Goes live {format(new Date(post.scheduled_at), "MMM d, p")}</span>
          )}

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Button variant="ghost" size="icon" onClick={() => openSettings("history")} aria-label="Version history">
              <History />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => openSettings("general")} aria-label="Story settings">
              <SlidersHorizontal />
            </Button>
            <Button variant="outline" size="sm" onClick={openPreview} disabled={busy}>
              {busyAction === "preview" ? <Loader2 className="animate-spin" aria-hidden /> : <Eye aria-hidden />} <span className="max-md:sr-only">Preview Draft</span>
            </Button>

            {canEditPost(user, post) && autosave && (
              <Button variant="outline" size="sm" onClick={() => void save(true)} disabled={saveState === "saving" || saveState === "conflict"} className="hidden sm:inline-flex">
                <Save aria-hidden /> Save
              </Button>
            )}

            {/* Contributors hand off to an editor. */}
            {!editor && isOwner && status === "DRAFT" && (
              <Button size="sm" onClick={() => runAction("submit", "submit", {}, "Sent for review. An editor will take a look.")} disabled={busy}>
                {busyAction === "submit" ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Send for Review
              </Button>
            )}

            {/* Editors and admins publish. */}
            {editor && status !== "PUBLISHED" && (
              <>
                <Popover onOpenChange={(o) => o && setScheduleMin(format(new Date(Date.now() + 60_000), "yyyy-MM-dd'T'HH:mm"))}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" disabled={busy}>
                      <CalendarClock aria-hidden /> <span className="max-md:sr-only">Schedule</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="schedule-at">Publish at (your local time)</Label>
                      <Input id="schedule-at" type="datetime-local" min={scheduleMin} value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
                    </div>
                    <Button
                      size="sm"
                      className="w-full"
                      disabled={!scheduleAt || busy}
                      onClick={() => {
                        const when = new Date(scheduleAt);
                        if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
                          toast.error("Pick a time in the future");
                          return;
                        }
                        void runAction("schedule", "schedule", { scheduled_at: when.toISOString() }, `Scheduled for ${format(when, "PPp")}`);
                      }}
                    >
                      {busyAction === "schedule" && <Loader2 className="animate-spin" aria-hidden />}
                      Schedule Story
                    </Button>
                  </PopoverContent>
                </Popover>
                <Button size="sm" onClick={() => runAction("publish", "publish", {}, "Your story is live")} disabled={busy || saveState === "conflict"}>
                  {busyAction === "publish" ? <Loader2 className="animate-spin" aria-hidden /> : <Rocket aria-hidden />} Publish Story
                </Button>
              </>
            )}
            {canEditPost(user, post) && !autosave && (
              <Button size="sm" onClick={() => void save(true)} disabled={saveState === "saving" || saveState === "conflict"}>
                {saveState === "saving" ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />} Update Story
              </Button>
            )}

            {editor && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {(status === "PUBLISHED" || status === "SCHEDULED") && (
                    <DropdownMenuItem disabled={busy} onSelect={() => void runAction("unpublish", "unpublish", {}, "Moved back to drafts")}>
                      <Undo2 aria-hidden /> Move back to Drafts
                    </DropdownMenuItem>
                  )}
                  {status === "PUBLISHED" && (
                    <DropdownMenuItem asChild>
                      <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer">
                        <Eye aria-hidden /> View live story
                      </a>
                    </DropdownMenuItem>
                  )}
                  {status !== "ARCHIVED" && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={busy} onSelect={() => void runAction("archive", "archive", {}, "Story archived")}>
                        <Archive aria-hidden /> Archive story
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </header>

      {saveState === "conflict" && (
        <div role="alert" className="mx-auto mt-4 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 text-destructive" aria-hidden />
          <span className="min-w-48 flex-1">
            Someone saved a newer version of this story. Your latest edits were <strong>not</strong> saved, and autosave is paused.
          </span>
          <Button variant="outline" size="sm" onClick={copyLocalChanges}>
            <Copy aria-hidden /> Copy my content
          </Button>
          <Button size="sm" onClick={loadLatest}>
            <RefreshCw aria-hidden /> Load latest
          </Button>
        </div>
      )}

      {!canEditPost(user, post) && (
        <p className="mx-auto mt-4 w-full max-w-3xl rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
          This story is read-only for you{status !== "DRAFT" && status !== "IN_REVIEW" ? ` while it’s ${status.toLowerCase().replace("_", " ")}` : ""}.
        </p>
      )}

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-10 pb-32 sm:px-6 sm:pt-14">
        {draft.cover_image_url ? (
          <button type="button" onClick={() => openSettings("general")} className="group relative mb-8 block w-full overflow-hidden rounded-2xl border" aria-label="Change cover image">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote cover preview */}
            <img src={draft.cover_image_url} alt="" className="aspect-[2/1] w-full object-cover" />
            <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg bg-background/90 px-2.5 py-1.5 text-xs font-medium opacity-0 shadow-card backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <ImagePlus className="size-3.5" aria-hidden /> Change cover
            </span>
          </button>
        ) : (
          editable && (
            <Button variant="ghost" size="sm" onClick={() => openSettings("general")} className="mb-4 -ml-2 text-muted-foreground">
              <ImagePlus aria-hidden /> Add a cover image
            </Button>
          )
        )}

        <label htmlFor="post-title" className="sr-only">
          Headline
        </label>
        <textarea
          ref={titleRef}
          id="post-title"
          value={draft.title}
          disabled={!editable}
          autoFocus={draft.title === ""}
          onChange={(e) => setField("title", e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              document.getElementById("post-subtitle")?.focus();
            }
          }}
          rows={1}
          maxLength={200}
          placeholder="Give your story a compelling headline…"
          className="field-sizing-content w-full resize-none bg-transparent font-serif text-4xl leading-tight font-bold tracking-tight text-balance outline-none placeholder:text-muted-foreground/50 disabled:opacity-70 sm:text-5xl"
        />

        <label htmlFor="post-subtitle" className="sr-only">
          Subtitle
        </label>
        <textarea
          id="post-subtitle"
          value={draft.excerpt}
          disabled={!editable}
          onChange={(e) => setField("excerpt", e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              document.querySelector<HTMLElement>(".tiptap")?.focus();
            }
          }}
          rows={1}
          maxLength={300}
          placeholder="Add a short subtitle that makes people want to keep reading…"
          className="mt-3 mb-8 field-sizing-content w-full resize-none bg-transparent font-serif text-xl leading-relaxed text-muted-foreground outline-none placeholder:text-muted-foreground/40 disabled:opacity-70 sm:text-2xl"
        />

        <RichTextEditor key={contentKey} initialHtml={draft.content_html} editable={editable} onChange={(html) => setField("content_html", html)} />

        <p className="mt-16 text-xs text-muted-foreground">
          By {post.author.display_name}
          {post.published_at && <> · first published {format(new Date(post.published_at), "PP")}</>} · v{post.version}
        </p>
      </main>

      <div className="pointer-events-none fixed bottom-4 left-4 z-20 rounded-lg border bg-card/90 px-3 py-1.5 font-mono text-xs text-muted-foreground shadow-card backdrop-blur-md" aria-live="off">
        {words.toLocaleString()} {words === 1 ? "word" : "words"} · {Math.max(1, Math.ceil(words / 220))} min read
      </div>

      <SettingsPanel
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        draft={draft}
        setField={setField}
        editable={editable}
        isEditor={editor}
        onSlugEdited={() => {
          slugTouchedRef.current = true;
        }}
        postId={post.id}
        beforeRestore={() => save(false)}
        getExpectedVersion={() => versionRef.current}
        onRestored={(p) => applyServerPost(p, { resetDraft: true })}
        onConflict={markConflict}
      />
    </div>
  );
}
