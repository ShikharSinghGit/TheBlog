"use client";

import { cn } from "@/lib/utils";

const PALETTE = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#ef4444"];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}

/** Avatar image with a deterministic colored-initials fallback (also shown if the image 404s). */
export function Avatar({ name, src, size = 36, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const color = PALETTE[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium text-white ring-1 ring-border", className)}
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
      aria-hidden={src ? undefined : true}
    >
      <span aria-hidden>{initials(name)}</span>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- tiny avatar; remote host is configurable
        <img src={src} alt={name} loading="lazy" className="absolute inset-0 size-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
      )}
    </span>
  );
}
