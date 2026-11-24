"use client";

import {
  ChevronsLeft,
  ChevronsRight,
  CircleDot,
  ExternalLink,
  FileText,
  FileClock,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Menu,
  PencilLine,
  Plus,
  Rocket,
  ScrollText,
  SearchCheck,
  Users,
  Archive,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/site/avatar";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { useStudioUser } from "@/components/studio/providers";
import { useCreateStory } from "@/components/studio/use-create-story";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ROLE_LABEL } from "@/lib/labels";
import { siteConfig } from "@/lib/site";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** `?status=` value this item represents on /studio, or undefined for other pages. */
  status?: string | null;
  match?: string;
}

const STORIES: NavItem[] = [
  { label: "All Stories", href: "/studio", icon: FileText, status: null },
  { label: "Drafts", href: "/studio?status=DRAFT", icon: PencilLine, status: "DRAFT" },
  { label: "In Review", href: "/studio?status=IN_REVIEW", icon: SearchCheck, status: "IN_REVIEW" },
  { label: "Scheduled", href: "/studio?status=SCHEDULED", icon: FileClock, status: "SCHEDULED" },
  { label: "Published", href: "/studio?status=PUBLISHED", icon: Rocket, status: "PUBLISHED" },
  { label: "Archived", href: "/studio?status=ARCHIVED", icon: Archive, status: "ARCHIVED" },
];
const LIBRARY: NavItem[] = [{ label: "Media Library", href: "/studio/media", icon: ImageIcon, match: "/studio/media" }];
const ADMIN: NavItem[] = [
  { label: "Team & Roles", href: "/studio/users", icon: Users, match: "/studio/users" },
  { label: "Audit Log", href: "/studio/audit-logs", icon: ScrollText, match: "/studio/audit-logs" },
];

function NavGroup({ title, items, collapsed, isActive, onNavigate }: { title?: string; items: NavItem[]; collapsed: boolean; isActive: (i: NavItem) => boolean; onNavigate?: () => void }) {
  return (
    <div className="space-y-1">
      {title && !collapsed && <p className="px-3 pb-1 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">{title}</p>}
      {title && collapsed && <div className="mx-3 my-2 h-px bg-border" aria-hidden />}
      {items.map((item) => {
        const active = isActive(item);
        const link = (
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              collapsed && "justify-center px-0",
              active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <item.icon className="size-4 shrink-0" aria-hidden />
            {!collapsed && item.label}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
        ) : (
          <div key={item.href}>{link}</div>
        );
      })}
    </div>
  );
}

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const user = useStudioUser();
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const create = useCreateStory();
  const [signingOut, setSigningOut] = useState(false);
  const status = params.get("status");

  const isActive = (item: NavItem) =>
    item.match ? pathname.startsWith(item.match) : pathname === "/studio" && (item.status ?? null) === status;

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("We couldn’t sign you out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-6">
      <div className={cn("flex items-center gap-2", collapsed ? "justify-center" : "px-1")}>
        <Link href="/" className="inline-flex items-center gap-2" aria-label={`${siteConfig.name} home`}>
          <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-foreground font-serif text-lg leading-none font-semibold text-background">
            {siteConfig.name.charAt(0)}
          </span>
          {!collapsed && (
            <span className="leading-tight">
              <span className="block font-serif text-base font-semibold">{siteConfig.name}</span>
              <span className="block font-mono text-[10px] tracking-widest text-muted-foreground uppercase">Studio</span>
            </span>
          )}
        </Link>
      </div>

      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" onClick={() => create.mutate()} disabled={create.isPending} aria-label="New Story">
              {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">New Story</TooltipContent>
        </Tooltip>
      ) : (
        <Button className="w-full justify-center" onClick={() => create.mutate()} disabled={create.isPending}>
          {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} New Story
        </Button>
      )}

      <nav aria-label="Studio" className="-mx-1 flex-1 space-y-5 overflow-y-auto px-1">
        <NavGroup title="Stories" items={STORIES} collapsed={collapsed} isActive={isActive} onNavigate={onNavigate} />
        <NavGroup title="Library" items={LIBRARY} collapsed={collapsed} isActive={isActive} onNavigate={onNavigate} />
        {user.role === "ADMIN" && <NavGroup title="Admin" items={ADMIN} collapsed={collapsed} isActive={isActive} onNavigate={onNavigate} />}
      </nav>

      <div className="space-y-3 border-t pt-4">
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <Button variant="ghost" size={collapsed ? "icon" : "sm"} asChild className={cn(!collapsed && "flex-1 justify-start")}>
            <Link href="/" target="_blank" aria-label="View site">
              <ExternalLink aria-hidden /> {!collapsed && "View site"}
            </Link>
          </Button>
          <ThemeToggle />
        </div>
        <div className={cn("flex items-center gap-3 rounded-xl border bg-card p-2.5", collapsed && "flex-col border-0 bg-transparent p-0")}>
          <Avatar name={user.display_name} src={user.avatar_url} size={34} />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.display_name}</p>
              <p className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-px text-[11px] font-medium text-brand">
                <CircleDot className="size-2.5" aria-hidden /> {ROLE_LABEL[user.role]}
              </p>
            </div>
          )}
          <Button variant="ghost" size="icon-sm" onClick={signOut} disabled={signingOut} aria-label="Sign out">
            {signingOut ? <Loader2 className="animate-spin" /> : <LogOut />}
          </Button>
        </div>
      </div>
    </div>
  );
}

const COLLAPSE_KEY = "studio:sidebar-collapsed";

export function StudioShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore persisted preference after hydration
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);

  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  }

  // The editor is distraction-free: no sidebar, full-width canvas.
  if (pathname.startsWith("/studio/posts/")) return <div className="flex min-h-svh flex-1 flex-col">{children}</div>;

  return (
    <div className="flex min-h-svh flex-1">
      <aside
        className={cn(
          "sticky top-0 hidden h-svh shrink-0 border-r bg-sidebar p-4 transition-[width] duration-200 md:block",
          collapsed ? "w-[72px]" : "w-64",
        )}
      >
        <SidebarBody collapsed={collapsed} />
        <Button
          variant="outline"
          size="icon-sm"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="absolute top-6 -right-3 z-10 size-6 rounded-full bg-background shadow-card"
        >
          {collapsed ? <ChevronsRight className="size-3" /> : <ChevronsLeft className="size-3" />}
        </Button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md md:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 bg-sidebar p-4">
              <SheetTitle className="sr-only">Studio menu</SheetTitle>
              <SheetDescription className="sr-only">Navigate between stories, the media library and settings.</SheetDescription>
              <SidebarBody collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="font-serif text-lg font-semibold">Studio</span>
        </div>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-10">{children}</main>
      </div>
    </div>
  );
}
