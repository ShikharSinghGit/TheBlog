import type { Metadata } from "next";
import { Suspense } from "react";

import { StudioProviders } from "@/components/studio/providers";
import { StudioShell } from "@/components/studio/studio-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/api/session";

export const metadata: Metadata = {
  title: { default: "Studio", template: "%s · Studio" },
  robots: { index: false, follow: false },
};

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  // Server-side session check against FastAPI (/auth/me); redirects to login if invalid.
  const user = await requireUser();
  return (
    <StudioProviders user={user}>
      <StudioShell>{children}</StudioShell>
    </StudioProviders>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-svh" aria-busy="true" aria-label="Loading studio">
      <div className="hidden w-64 border-r bg-sidebar p-4 md:block">
        <Skeleton className="mb-6 h-9 w-full" />
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 space-y-4 p-8">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );
}

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <Suspense fallback={<ShellFallback />}>
        <AuthenticatedShell>{children}</AuthenticatedShell>
      </Suspense>
    </div>
  );
}
