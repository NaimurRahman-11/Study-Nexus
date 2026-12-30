"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, FolderKanban, LayoutGrid, Loader2, Search, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CATEGORY_LABELS, CONCEPT_CATEGORIES, type ConceptCategory } from "@/lib/constants";
import { formatBilingualLabel } from "@/lib/normalize";
import type { ConceptSummary, Subject } from "@/lib/types";

function ConceptCard({ c }: { c: ConceptSummary }) {
  return (
    <Link
      href={`/revise/${c.id}`}
      className="group surface-card hover:border-emerald-400 dark:hover:border-emerald-600 p-4 sm:p-5 transition-all hover:-translate-y-0.5 flex flex-col justify-between gap-3"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 text-base leading-snug">
            {formatBilingualLabel(c.name_en, c.name_bn)}
          </h3>
          {c.subject_count > 1 && (
            <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
              {c.subject_count} subj
            </span>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
          <span>{CATEGORY_LABELS[c.category] ?? c.category}</span>
          <span>·</span>
          <span>{c.fact_count} notes</span>
          <span>·</span>
          <span
            className={`capitalize font-semibold ${
              c.confidence === "mastered"
                ? "text-emerald-600 dark:text-emerald-400"
                : c.confidence === "learning"
                ? "text-amber-600 dark:text-amber-400"
                : "text-slate-400"
            }`}
          >
            {c.confidence}
          </span>
        </div>
        {c.aliases.length > 0 && (
          <div className="mt-1.5 text-[11px] text-slate-400 truncate">
            Also: {c.aliases.slice(0, 3).join(", ")}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {c.subjects.map((s) => (
          <span
            key={s.id}
            className="inline-flex items-center gap-1 rounded-full bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 px-2 py-0.5 text-[10px] font-medium"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            {s.name}
          </span>
        ))}
      </div>
    </Link>
  );
}

function ReviseListContent() {
  const searchParams = useSearchParams();
  const initialSubject = searchParams.get("subjectId") ?? "";

  const [concepts, setConcepts] = useState<ConceptSummary[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [multiOnly, setMultiOnly] = useState(false);
  const [viewMode, setViewMode] = useState<"collections" | "grid">("collections");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (subjectId) params.set("subjectId", subjectId);
      if (multiOnly) params.set("multiOnly", "true");

      fetch(`/api/concepts?${params.toString()}`)
        .then((r) => r.json())
        .then((json) => {
          setConcepts(json.concepts ?? []);
          if (json.subjects) setSubjects(json.subjects);
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => clearTimeout(timer);
  }, [query, subjectId, multiOnly]);

  // Group into organized topic collections by category
  const groupedByCategory = CONCEPT_CATEGORIES.map((cat: ConceptCategory) => ({
    category: cat,
    label: CATEGORY_LABELS[cat],
    items: concepts.filter((c) => c.category === cat),
  })).filter((g) => g.items.length > 0);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <BookOpen className="h-5 w-5" />
              </span>
              Knowledge Collections
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Everything collected from your books is automatically clustered into organized topics with cross-subject suggestion cards inside.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-1 self-start">
            <button
              onClick={() => setViewMode("collections")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                viewMode === "collections"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" /> Collections
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                viewMode === "grid"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> All
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="surface-card p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Charyapad, চর্যাপদ, Pala Dynasty, পাল বংশ, Haraprasad…"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
              />
            </div>

            <button
              onClick={() => setMultiOnly((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold border transition-all active:scale-95 ${
                multiOnly
                  ? "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-200"
                  : "bg-white/90 border-slate-300/80 text-slate-700 dark:bg-slate-950/70 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Multi-subject only
            </button>
          </div>

          {subjects.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar sm:flex-wrap sm:overflow-visible">
              <button
                onClick={() => setSubjectId("")}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition-all ${
                  !subjectId
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                    : "bg-white/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                All subjects
              </button>
              {subjects.map((s) => {
                const active = subjectId === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSubjectId(active ? "" : s.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium border transition-all ${
                      active
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                        : "bg-white/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name_bn ? s.name_bn : s.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="surface-card h-32 p-4" />
            ))}
          </div>
        ) : concepts.length === 0 ? (
          <div className="surface-card border-dashed p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No matching topic collections yet
            </p>
            <p className="text-xs text-slate-500">
              Upload a few book pages or screenshots to start building your linked study collections.
            </p>
          </div>
        ) : viewMode === "collections" ? (
          <div className="space-y-6">
            {groupedByCategory.map((group) => (
              <section key={group.category} className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {group.label}
                  </h2>
                  <span className="rounded-full bg-slate-200/70 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {group.items.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {group.items.map((c) => (
                    <ConceptCard key={c.id} c={c} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {concepts.map((c) => (
              <ConceptCard key={c.id} c={c} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function RevisePage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="flex h-40 items-center justify-center text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading…
          </div>
        </AppShell>
      }
    >
      <ReviseListContent />
    </Suspense>
  );
}
