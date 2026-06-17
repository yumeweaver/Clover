"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Moon,
  Settings,
  Smile,
  Sun,
  Coins,
  Plus,
  Banknote,
  ShoppingCart,
  Handshake,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useLiveQuery } from "dexie-react-hooks";
import { listMonths } from "@/lib/repo";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { triggerSync } from "@/lib/sync";
import { getMeta } from "@/lib/db";
import { UniversalSearch } from "@/components/universal-search";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, match: (p: string) => p === "/" || p.startsWith("/months") },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, match: (p: string) => p.startsWith("/calendar") },
  { href: "/budget", label: "Budget", icon: Coins, match: (p: string) => p.startsWith("/budget") },
  { href: "/smiley", label: "Goal", icon: Target, match: (p: string) => p.startsWith("/smiley") },
  { href: "/settings", label: "Settings", icon: Settings, match: (p: string) => p.startsWith("/settings") },
];

const STORAGE_KEY = "clover-sidebar-collapsed";

function ThemeToggle({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  if (!mounted) return <div className={cn("h-8 w-8", className)} />;

  const isDark = resolvedTheme === "dark";

  return (
    <button
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        className,
      )}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [entryPickerOpen, setEntryPickerOpen] = React.useState(false);

  const months = useLiveQuery(() => listMonths(), [], undefined);
  const latestMonth = months?.[0] ?? null;
  const onboardingComplete = useLiveQuery(() => getMeta<boolean>("onboardingComplete", false), [], undefined);

  // Hydrate from localStorage only after mount to avoid SSR mismatch
  React.useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === "true") setCollapsed(true);
    } catch {}

    // Check for any pending toasts across reload/redirects
    try {
      const pending = sessionStorage.getItem("clover-pending-toast");
      if (pending) {
        toast.success(pending);
        sessionStorage.removeItem("clover-pending-toast");
      }
    } catch {}

    setMounted(true);
  }, []);

  // Register service worker for offline support (PWA)
  React.useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          console.log("Service worker registered successfully:", reg.scope);
        })
        .catch((err) => {
          console.error("Service worker registration failed:", err);
        });
    }
  }, []);

  // Listen to active Supabase auth sessions and trigger sync on change/mount
  React.useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session) {
          triggerSync().catch(() => {});
        }
      });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session) {
          triggerSync().catch(() => {});
        }
      });

      return () => {
        subscription.unsubscribe();
      };
    }
  }, []);

  // Cross-tab wipe detection: poll localStorage every 2s as the reliable approach.
  // The storage event is faster but can be missed in some Next.js SSR/hydration scenarios.
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    // Record the wipe timestamp this tab last saw (so we only react to NEW wipes)
    let lastKnownWipe = localStorage.getItem("clover-wipe") ?? "0";

    function checkWipe() {
      const current = localStorage.getItem("clover-wipe") ?? "0";
      if (current !== lastKnownWipe && current !== "0") {
        window.location.href = "/";
      }
    }

    // Faster path: storage event fires immediately when another tab writes
    function onStorage(e: StorageEvent) {
      if (e.key === "clover-wipe") {
        window.location.href = "/";
      }
    }
    window.addEventListener("storage", onStorage);

    // Reliable fallback: poll every 2 seconds
    const poll = setInterval(checkWipe, 2000);

    return () => {
      window.removeEventListener("storage", onStorage);
      clearInterval(poll);
    };
  }, []);

  // Reactive IndexedDB wipe handler: if onboardingComplete becomes false (e.g. database cleared in another tab)
  // and we are currently on a subpage, redirect to "/" immediately.
  React.useEffect(() => {
    if (mounted && onboardingComplete === false && pathname !== "/") {
      window.location.href = "/";
    }
  }, [mounted, onboardingComplete, pathname]);

  // Use the real collapsed state only after mount; always expanded during SSR
  const isCollapsed = mounted && collapsed;

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(STORAGE_KEY, String(next)); } catch {}
      return next;
    });
  }

  if (onboardingComplete === false || onboardingComplete === undefined) {
    return (
      <div className="relative min-h-dvh flex">
        {onboardingComplete !== undefined && (
          <div className="absolute right-4 top-4 z-50 md:hidden">
            <ThemeToggle className="h-9 w-9 bg-card border shadow-md rounded-full flex items-center justify-center" />
          </div>
        )}
        <main className="flex-1 w-full">{children}</main>
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh md:flex">
      {/* Mobile top-right theme toggle */}
      <div className="absolute right-4 top-4 z-50 md:hidden">
        <ThemeToggle className="h-9 w-9 bg-card border shadow-md rounded-full flex items-center justify-center" />
      </div>

      {/* Desktop side rail */}
      <aside
        className={cn(
          "hidden md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:bg-card transition-[width] duration-200 ease-in-out",
          isCollapsed ? "md:w-[68px]" : "md:w-60",
        )}
      >
        {/* Header */}
        <div className={cn(
          "flex items-center py-5 transition-[padding] duration-200",
          isCollapsed ? "justify-center px-3" : "px-6",
        )}>
          {isCollapsed ? (
            <span className="text-2xl" title="Clover">🤑</span>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-2xl">🤑</span>
              <span className="font-semibold tracking-tight">Clover</span>
            </div>
          )}
        </div>

        {/* Nav links */}
        <nav className={cn("flex flex-col gap-1", isCollapsed ? "px-2" : "px-3")}>
          {NAV.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={isCollapsed ? item.label : undefined}
                className={cn(
                  "flex items-center rounded-lg text-sm font-medium transition-colors",
                  isCollapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCollapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Bottom actions */}
        <div className={cn(
          "flex items-center border-t py-3",
          isCollapsed ? "flex-col-reverse gap-1 px-2" : "justify-between px-3",
        )}>
          <button
            onClick={toggleCollapsed}
            className={cn(
              "inline-flex items-center rounded-md text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              isCollapsed ? "h-8 w-8 justify-center" : "gap-3 px-3 py-2",
            )}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Collapse</span>
              </>
            )}
          </button>
          <ThemeToggle />
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 pb-24 md:pb-0">{children}</main>

      {/* Mobile Floating Action Button (FAB) for adding entries outside the Dashboard */}
      {pathname !== "/" && latestMonth && (
        <>
          <button
            onClick={() => setEntryPickerOpen(true)}
            className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-xl border-2 border-dashed border-primary/65 bg-background/95 backdrop-blur-md text-primary shadow-xl hover:border-primary/85 hover:bg-background transition-all active:scale-95 md:hidden"
            aria-label="Add entry"
          >
            <Plus className="h-7 w-7" />
          </button>
          
          <Dialog open={entryPickerOpen} onOpenChange={setEntryPickerOpen}>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>What are you adding?</DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { tab: "income",   label: "Income",   icon: <Banknote className="h-6 w-6" />,      color: "text-[hsl(var(--success))]" },
                  { tab: "expenses", label: "Expense",  icon: <ShoppingCart className="h-6 w-6" />,   color: "text-[hsl(var(--warning))]" },
                  { tab: "debt",     label: "Debt",     icon: <Handshake className="h-6 w-6" />,      color: "text-destructive" },
                  { tab: "goals",    label: "Goal",     icon: <Target className="h-6 w-6" />,         color: "text-primary" },
                ].map(({ tab, label, icon, color }) => (
                  <button
                    key={tab}
                    onClick={() => {
                      setEntryPickerOpen(false);
                      window.location.href = `/months/${latestMonth.period}?tab=${tab}&add=true`;
                    }}
                    className="flex flex-col items-center gap-2 rounded-xl border border-border p-5 transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <span className={color}>{icon}</span>
                    <span className="text-sm font-medium">{label}</span>
                  </button>
                ))}
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* Mobile Floating Action Button (FAB) for Search */}
      <UniversalSearch variant="fab" showPlusButton={pathname !== "/" && latestMonth !== null} />

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden pb-safe">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {NAV.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
