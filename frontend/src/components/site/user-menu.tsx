"use client";

import { LayoutDashboard, LogOut, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/site/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { UserOut } from "@/lib/types";

type State = { status: "loading" } | { status: "anon" } | { status: "user"; user: UserOut };

/** Client-side so the public pages themselves stay fully static/cacheable. */
export function UserMenu() {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { user: UserOut | null }) => !cancelled && setState(d.user ? { status: "user", user: d.user } : { status: "anon" }))
      .catch(() => !cancelled && setState({ status: "anon" }));
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setState({ status: "anon" });
    toast.success("You’re signed out. See you soon!");
    router.refresh();
  }

  if (state.status === "loading") return <div className="h-9 w-24" aria-hidden />;

  if (state.status === "anon") {
    return (
      <div className="flex items-center gap-1.5">
        <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
          <Link href="/login">Sign in</Link>
        </Button>
        <Button size="sm" asChild>
          <Link href="/signup">Get started</Link>
        </Button>
      </div>
    );
  }

  const { user } = state;
  return (
    <div className="flex items-center gap-2">
      <Button size="sm" asChild>
        <Link href="/studio" prefetch={false}>
          <PenLine aria-hidden /> <span className="hidden sm:inline">Write</span>
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Account menu" className="rounded-full focus-visible:ring-2 focus-visible:ring-ring">
            <Avatar name={user.display_name} src={user.avatar_url} size={32} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="space-y-0.5">
            <span className="block truncate text-sm font-medium">{user.display_name}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/studio" prefetch={false}>
              <LayoutDashboard aria-hidden /> Open Studio
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={signOut}>
            <LogOut aria-hidden /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
