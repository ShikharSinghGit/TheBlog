"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import DOMPurify from "isomorphic-dompurify";
import { ArrowLeft, Check, ImagePlus, Loader2, Plus, RotateCcw, UploadCloud, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api, errorMessage } from "@/lib/api/client";
import { uploadImage } from "@/lib/image";
import { siteConfig } from "@/lib/site";
import type { Revision, RevisionSummary, StudioPost, TagOut } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface Draft {
  title: string;
  slug: string;
  excerpt: string;
  content_html: string;
  cover_image_url: string;
  seo_title: string;
  seo_description: string;
  tag_ids: string[];
  featured: boolean;
}

export type SetField = <K extends keyof Draft>(key: K, value: Draft[K]) => void;
export type SettingsTab = "general" | "seo" | "history";

/** Live character counter: neutral under the recommendation, amber over it, red past the hard limit. */
function Counter({ value, recommended, max }: { value: string; recommended: number; max: number }) {
  const n = value.length;
  return (
    <span
      className={cn("font-mono text-xs tabular-nums", n > max ? "text-destructive" : n > recommended ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}
      aria-label={`${n} of ${recommended} recommended characters`}
    >
      {n}/{recommended}
    </span>
  );
}

function Field({ label, htmlFor, hint, right, children }: { label: string; htmlFor?: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={htmlFor} className="text-sm font-medium">
          {label}
        </Label>
        {right}
      </div>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// ------------------------------------------------------------------------------------ cover

function CoverDrop({ url, editable, onChange }: { url: string; editable: boolean; onChange: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file (JPG, PNG, WebP or AVIF).");
      return;
    }
    setUploading(true);
    try {
      onChange(await uploadImage(file));
      toast.success("Cover image added");
    } catch (err) {
      toast.error(`We couldn’t upload that image: ${errorMessage(err)}`);
    } finally {
      setUploading(false);
    }
  }

  if (url) {
    return (
      <div className="group relative overflow-hidden rounded-xl border">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote cover preview */}
        <img src={url} alt="Cover preview" className="aspect-[2/1] w-full object-cover" />
        {editable && (
          <div className="absolute inset-0 flex items-end justify-end gap-2 bg-gradient-to-t from-black/50 to-transparent p-3 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <Button variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />} Replace
            </Button>
            <Button variant="secondary" size="icon-sm" onClick={() => onChange("")} aria-label="Remove cover image">
              <X />
            </Button>
          </div>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={!editable || uploading}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files[0]); }}
        className={cn(
          "flex aspect-[2/1] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-muted/30 px-4 text-center transition-colors hover:bg-muted/60 disabled:opacity-60",
          dragging && "border-brand bg-brand/5",
        )}
      >
        {uploading ? <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden /> : <UploadCloud className="size-6 text-muted-foreground" aria-hidden />}
        <span className="text-sm font-medium">{uploading ? "Uploading…" : "Drag a cover image here, or click to browse"}</span>
        <span className="text-xs text-muted-foreground">Wide images work best (2:1). We optimize it for you.</span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

// ------------------------------------------------------------------------------------ topics

function TopicPicker({ selected, onChange, disabled, canCreate }: { selected: string[]; onChange: (ids: string[]) => void; disabled: boolean; canCreate: boolean }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const tags = useQuery({ queryKey: ["tags"], queryFn: ({ signal }) => api<TagOut[]>("/tags", { signal }) });

  const create = useMutation({
    mutationFn: (tagName: string) => api<TagOut>("/tags", { method: "POST", body: { name: tagName } }),
    onSuccess: (tag) => {
      queryClient.setQueryData<TagOut[]>(["tags"], (old) => [...(old ?? []), tag].sort((a, b) => a.name.localeCompare(b.name)));
      onChange([...selected, tag.id]);
      setName("");
    },
    onError: (err) => toast.error(`We couldn’t add that topic: ${errorMessage(err)}`),
  });

  return (
    <div className="space-y-3">
      {tags.isPending && <Skeleton className="h-8 w-full" />}
      {tags.data?.length === 0 && <p className="text-sm text-muted-foreground">No topics yet. {canCreate ? "Add the first one below." : "An editor can add some."}</p>}
      <div className="flex flex-wrap gap-2">
        {tags.data?.map((tag) => {
          const on = selected.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((x) => x !== tag.id) : [...selected, tag.id])}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-50",
                on ? "border-brand bg-brand/10 font-medium text-brand" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {on && <Check className="size-3.5" aria-hidden />} {tag.name}
            </button>
          );
        })}
      </div>
      {canCreate && !disabled && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate(name.trim());
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Create a new topic…" aria-label="New topic name" maxLength={50} />
          <Button type="submit" variant="outline" size="icon" disabled={!name.trim() || create.isPending} aria-label="Add topic">
            {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          </Button>
        </form>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------ tabs

function GeneralTab({ draft, setField, editable, isEditor, onSlugEdited }: { draft: Draft; setField: SetField; editable: boolean; isEditor: boolean; onSlugEdited: () => void }) {
  return (
    <div className="space-y-7">
      <Field label="Cover image">
        <CoverDrop url={draft.cover_image_url} editable={editable} onChange={(u) => setField("cover_image_url", u)} />
      </Field>

      <Field label="Topics" hint="Readers can browse and filter stories by topic.">
        <TopicPicker selected={draft.tag_ids} onChange={(ids) => setField("tag_ids", ids)} disabled={!editable} canCreate={isEditor} />
      </Field>

      <Field label="Story URL" htmlFor="slug" hint="Changing the URL of a published story keeps the old link working with a permanent redirect.">
        <div className="flex items-center rounded-md border bg-background focus-within:ring-3 focus-within:ring-ring/40">
          <span className="pl-3 font-mono text-sm text-muted-foreground">/blog/</span>
          <input
            id="slug"
            value={draft.slug}
            disabled={!editable}
            onChange={(e) => {
              onSlugEdited();
              setField("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
            }}
            className="h-9 min-w-0 flex-1 bg-transparent px-1 font-mono text-sm outline-none disabled:opacity-50"
            spellCheck={false}
          />
        </div>
      </Field>

      {isEditor && (
        <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
          <div className="space-y-0.5">
            <Label htmlFor="featured" className="text-sm font-medium">
              Feature on the homepage
            </Label>
            <p className="text-xs text-muted-foreground">Featured stories lead the homepage and the “Featured” sort.</p>
          </div>
          <Switch id="featured" checked={draft.featured} disabled={!editable} onCheckedChange={(v) => setField("featured", v)} />
        </div>
      )}
    </div>
  );
}

function SeoTab({ draft, setField, editable }: { draft: Draft; setField: SetField; editable: boolean }) {
  const title = draft.seo_title || draft.title || "Untitled story";
  const description = draft.seo_description || draft.excerpt || "Add a description so searchers know what your story is about.";
  const host = new URL(siteConfig.url).host;
  const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

  return (
    <div className="space-y-7">
      <section aria-label="Google search preview" className="space-y-2">
        <p className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase">How it looks on Google</p>
        <div className="rounded-xl border bg-white p-4 shadow-card dark:bg-[#202124]">
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-100">{siteConfig.name.charAt(0)}</span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm text-[#202124] dark:text-[#e8eaed]">{siteConfig.name}</p>
              <p className="truncate text-xs text-[#4d5156] dark:text-[#bdc1c6]">
                {host} › blog › {draft.slug || "your-story"}
              </p>
            </div>
          </div>
          <p className="text-xl leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{truncate(title, 60)}</p>
          <p className="mt-1 text-sm leading-snug text-[#4d5156] dark:text-[#bdc1c6]">{truncate(description, 160)}</p>
        </div>
      </section>

      <Field label="SEO title" htmlFor="seo-title" right={<Counter value={draft.seo_title} recommended={60} max={70} />} hint="Defaults to your headline. Around 60 characters displays fully.">
        <Input id="seo-title" value={draft.seo_title} disabled={!editable} onChange={(e) => setField("seo_title", e.target.value)} placeholder={draft.title || "Same as your headline"} maxLength={70} />
      </Field>

      <Field label="Meta description" htmlFor="seo-desc" right={<Counter value={draft.seo_description} recommended={160} max={170} />} hint="Defaults to your subtitle. Keep it to about 160 characters.">
        <Textarea id="seo-desc" rows={3} value={draft.seo_description} disabled={!editable} onChange={(e) => setField("seo_description", e.target.value)} placeholder={draft.excerpt || "A one or two sentence summary for search results"} maxLength={170} />
      </Field>

      <section aria-label="Social card preview" className="space-y-2">
        <p className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase">How it looks when shared</p>
        <div className="overflow-hidden rounded-xl border bg-card shadow-card">
          <div className="aspect-[1.91/1] bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote cover preview */}
            {draft.cover_image_url ? <img src={draft.cover_image_url} alt="" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-sm text-muted-foreground">Add a cover image to improve shares</div>}
          </div>
          <div className="space-y-0.5 border-t p-3">
            <p className="font-mono text-[11px] text-muted-foreground uppercase">{host}</p>
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="line-clamp-2 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

const REASONS: Record<string, string> = {
  created: "Story created",
  autosave: "Autosaved",
  manual_save: "Saved by hand",
  submit: "Sent for review",
  publish: "Published",
  schedule: "Scheduled",
  unpublish: "Moved to drafts",
  archive: "Archived",
  scheduled_publish: "Published on schedule",
  seed: "Imported",
};
const reasonLabel = (r: string) => (r.startsWith("restore:") ? `Restored from ${r.slice(8)}` : (REASONS[r] ?? r));

function HistoryTab({
  postId,
  active,
  canRestore,
  beforeRestore,
  getExpectedVersion,
  onRestored,
  onConflict,
  onClose,
}: {
  postId: string;
  active: boolean;
  canRestore: boolean;
  beforeRestore: () => Promise<boolean>;
  getExpectedVersion: () => number;
  onRestored: (post: StudioPost) => void;
  onConflict: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const list = useQuery({
    queryKey: ["revisions", postId],
    queryFn: ({ signal }) => api<RevisionSummary[]>(`/studio/posts/${postId}/revisions`, { signal }),
    enabled: active,
  });
  const detail = useQuery({
    queryKey: ["revision", postId, selected],
    queryFn: ({ signal }) => api<Revision>(`/studio/posts/${postId}/revisions/${selected}`, { signal }),
    enabled: active && selected !== null,
  });

  const restore = useMutation({
    mutationFn: async (revisionId: string) => {
      if (!(await beforeRestore())) throw new Error("Save your current changes before restoring");
      return api<StudioPost>(`/studio/posts/${postId}/revisions/${revisionId}/restore`, { method: "POST", body: { expected_version: getExpectedVersion() } });
    },
    onSuccess: (post) => {
      toast.success("Version restored");
      onRestored(post);
      queryClient.invalidateQueries({ queryKey: ["revisions", postId] });
      setSelected(null);
      setConfirm(false);
      onClose();
    },
    onError: (err) => {
      setConfirm(false);
      if (err instanceof ApiError && err.isConflict) onConflict();
      else toast.error(`We couldn’t restore that version: ${errorMessage(err)}`);
    },
  });

  if (selected !== null) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
            <ArrowLeft aria-hidden /> All versions
          </Button>
          {canRestore && detail.data && (
            <Button size="sm" onClick={() => setConfirm(true)} disabled={restore.isPending}>
              <RotateCcw aria-hidden /> Restore this version
            </Button>
          )}
        </div>
        {detail.isPending && <Skeleton className="h-64 w-full" />}
        {detail.isError && <p className="text-sm text-destructive">{errorMessage(detail.error)}</p>}
        {detail.data && (
          <article className="space-y-3">
            <p className="font-mono text-xs text-muted-foreground">
              v{detail.data.version} · {format(new Date(detail.data.created_at), "PPp")}
            </p>
            <h3 className="font-serif text-xl font-semibold">{detail.data.title}</h3>
            {detail.data.excerpt && <p className="text-muted-foreground">{detail.data.excerpt}</p>}
            <div className="prose prose-sm max-w-none prose-neutral dark:prose-invert" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(detail.data.content_html, { FORBID_ATTR: ["style"] }) }} />
          </article>
        )}
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Restore this version?</AlertDialogTitle>
              <AlertDialogDescription>Your current text is saved as a new version first, so you can always come back to it.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Not now</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  if (detail.data) restore.mutate(detail.data.id);
                }}
                disabled={restore.isPending}
              >
                {restore.isPending && <Loader2 className="animate-spin" aria-hidden />} Restore version
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">We keep a snapshot when you save, change status, and roughly every ten minutes while you write.</p>
      {list.isPending && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
      {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
      {list.data?.length === 0 && <p className="text-sm text-muted-foreground">No earlier versions yet.</p>}
      <ul className="space-y-2">
        {list.data?.map((rev, i) => (
          <li key={rev.id}>
            <button type="button" onClick={() => setSelected(rev.id)} className="w-full rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">{reasonLabel(rev.reason)}</span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground">v{rev.version}{i === 0 ? " · latest" : ""}</span>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {rev.created_by?.display_name ?? "System"} ·{" "}
                <time dateTime={rev.created_at} title={format(new Date(rev.created_at), "PPpp")}>
                  {formatDistanceToNow(new Date(rev.created_at), { addSuffix: true })}
                </time>
              </p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------------------------ panel

export function SettingsPanel({
  open,
  onOpenChange,
  tab,
  onTabChange,
  draft,
  setField,
  editable,
  isEditor,
  onSlugEdited,
  postId,
  beforeRestore,
  getExpectedVersion,
  onRestored,
  onConflict,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  draft: Draft;
  setField: SetField;
  editable: boolean;
  isEditor: boolean;
  onSlugEdited: () => void;
  postId: string;
  beforeRestore: () => Promise<boolean>;
  getExpectedVersion: () => number;
  onRestored: (post: StudioPost) => void;
  onConflict: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle className="font-serif text-xl">Story settings</SheetTitle>
          <SheetDescription>Cover, topics, search appearance and version history.</SheetDescription>
        </SheetHeader>
        <Tabs value={tab} onValueChange={(v) => onTabChange(v as SettingsTab)} className="min-h-0 flex-1 gap-0">
          <TabsList className="mx-4 mt-4 grid w-auto grid-cols-3">
            <TabsTrigger value="general">General &amp; Cover</TabsTrigger>
            <TabsTrigger value="seo">SEO &amp; Social</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-10">
            <TabsContent value="general">
              <GeneralTab draft={draft} setField={setField} editable={editable} isEditor={isEditor} onSlugEdited={onSlugEdited} />
            </TabsContent>
            <TabsContent value="seo">
              <SeoTab draft={draft} setField={setField} editable={editable} />
            </TabsContent>
            <TabsContent value="history">
              <HistoryTab
                postId={postId}
                active={open && tab === "history"}
                canRestore={isEditor}
                beforeRestore={beforeRestore}
                getExpectedVersion={getExpectedVersion}
                onRestored={onRestored}
                onConflict={onConflict}
                onClose={() => onOpenChange(false)}
              />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
