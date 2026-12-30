"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("studynexus-theme", next ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label="Toggle color theme"
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-95 transition-all"
      >
        <Sun className="h-4 w-4 hidden dark:block text-amber-400" />
        <Moon className="h-4 w-4 block dark:hidden" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100/90 dark:text-slate-300 dark:hover:bg-slate-800/80 active:scale-[0.98] transition-all"
    >
      <Sun className="h-4 w-4 hidden dark:block text-amber-400" />
      <span className="hidden dark:inline">Light Mode</span>
      <Moon className="h-4 w-4 block dark:hidden text-slate-500" />
      <span className="inline dark:hidden">Dark Mode</span>
    </button>
  );
}
