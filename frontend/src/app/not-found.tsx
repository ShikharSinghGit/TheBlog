import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <p className="font-mono text-sm text-brand">404</p>
      <h1 className="font-serif text-3xl font-semibold tracking-tight">We can’t find that page</h1>
      <p className="text-muted-foreground">The link may be broken, or the story may have been moved or unpublished.</p>
      <Button asChild variant="outline">
        <Link href="/">Browse all stories</Link>
      </Button>
    </main>
  );
}
