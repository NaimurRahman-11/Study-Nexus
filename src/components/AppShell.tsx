"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  GitBranch,
  Home,
  Library,
  LogOut,
  Network,
  UploadCloud,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Hub", icon: Home },
  { href: "/upload", label: "Upload", icon: UploadCloud },
  { href: "/revise", label: "Revise", icon: BookOpen },
  { href: "/graph", label: "Graph", icon: Network },
  { href: "/library", label: "Library", icon: Library },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore if env not set
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Desktop Frosted Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/75 backdrop-blur-xl z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-200/60 dark:border-slate-800/70">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
            <GitBranch className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
              StudyNexus
            </div>
            <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              AI Study Graph
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all active:scale-[0.98]",
                  active
                    ? "bg-gradient-to-r from-emerald-500/15 to-teal-500/5 text-emerald-700 dark:from-emerald-500/20 dark:to-teal-500/5 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/20"
                    : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                )}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-500" />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-transform",
                    active ? "text-emerald-600 dark:text-emerald-400" : "group-hover:scale-110"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/60 dark:border-slate-800/70 space-y-1">
          <ThemeToggle />
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-400 active:scale-[0.98] transition-all"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Frosted Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 md:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-600/20">
            <GitBranch className="h-4 w-4" />
          </div>
          <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
            StudyNexus
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            onClick={handleSignOut}
            aria-label="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-red-600 active:scale-95 transition-all"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-28 md:pb-10">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8">{children}</div>
      </main>

      {/* Mobile Floating Glass Bottom Dock */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-3 inset-x-3 z-30 md:hidden rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl shadow-xl shadow-slate-900/10 dark:shadow-black/50 px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold transition-all active:scale-95",
                  active
                    ? "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "text-slate-500 dark:text-slate-400"
                )}
              >
                <Icon className={cn("h-5 w-5", active && "text-emerald-600 dark:text-emerald-400")} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
