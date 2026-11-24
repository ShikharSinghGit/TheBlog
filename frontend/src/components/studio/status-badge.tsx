import { STATUS_LABEL } from "@/lib/labels";
import type { PostStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const styles: Record<PostStatus, { pill: string; dot: string }> = {
  DRAFT: { pill: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300", dot: "bg-zinc-400" },
  IN_REVIEW: { pill: "bg-amber-500/10 text-amber-800 dark:text-amber-300", dot: "bg-amber-500" },
  SCHEDULED: { pill: "bg-sky-500/10 text-sky-800 dark:text-sky-300", dot: "bg-sky-500" },
  PUBLISHED: { pill: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300", dot: "bg-emerald-500" },
  ARCHIVED: { pill: "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400", dot: "bg-zinc-300 dark:bg-zinc-600" },
};

export function statusLabel(status: PostStatus): string {
  return STATUS_LABEL[status];
}

/** Color-coded status pill with a leading dot. Never relies on color alone: the label is always shown. */
export function StatusBadge({ status, className }: { status: PostStatus; className?: string }) {
  const s = styles[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", s.pill, className)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}
