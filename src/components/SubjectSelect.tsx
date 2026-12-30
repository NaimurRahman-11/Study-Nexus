"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Search } from "lucide-react";
import type { Subject } from "@/lib/types";

export function SubjectSelect({
  subjects,
  value,
  onChange,
  loading = false,
  disabled = false,
}: {
  subjects: Subject[];
  value: string;
  onChange: (subjectId: string) => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = subjects.find((s) => s.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const q = search.trim().toLowerCase();
  const filtered = subjects.filter((s) => {
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.name_bn ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled || (loading && subjects.length === 0)}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all outline-none ${
          open
            ? "border-emerald-500 ring-3 ring-emerald-500/15 bg-white dark:bg-slate-950"
            : "border-slate-300/80 dark:border-slate-700/80 bg-white/95 dark:bg-slate-950/90 hover:border-emerald-400"
        } disabled:opacity-60`}
      >
        {selected ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="h-3 w-3 rounded-full shrink-0 ring-2 ring-slate-200/70 dark:ring-slate-800"
              style={{ backgroundColor: selected.color }}
            />
            <div className="min-w-0 truncate">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {selected.name_bn || selected.name}
              </span>
              {selected.name_bn && (
                <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 ml-2">
                  · {selected.name}
                </span>
              )}
            </div>
          </div>
        ) : loading ? (
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            Loading BCS subjects…
          </span>
        ) : (
          <span className="text-sm text-slate-400">Select a BCS subject…</span>
        )}

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180 text-emerald-600" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-2 z-40 rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white/98 dark:bg-slate-900/98 backdrop-blur-xl shadow-2xl shadow-slate-900/15 dark:shadow-black/60 overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter subjects (বাংলা / English)…"
                className="w-full rounded-xl bg-slate-100/80 dark:bg-slate-950/80 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <ul className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500">
                No matching subject.
              </li>
            ) : (
              filtered.map((s) => {
                const isSelected = s.id === value;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(s.id);
                        setOpen(false);
                        setSearch("");
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold truncate">
                            {s.name_bn || s.name}
                          </div>
                          {s.name_bn && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {s.name}
                            </div>
                          )}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
