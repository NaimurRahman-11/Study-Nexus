"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, Loader2, Search, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CATEGORY_LABELS } from "@/lib/constants";
import { formatBilingualLabel } from "@/lib/normalize";
import type { ConceptSummary, Subject } from "@/lib/types";

function ReviseListContent() {
  const searchParams = useSearchParams();
  const initialSubject = searchParams.get("subjectId") ?? "";

  const [concepts, setConcepts] = useState<ConceptSummary[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [multiOnly, setMultiOnly] = useState(false);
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

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-emerald-600" />
            Revision Mode
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Search any concept in Bengali or English (e.g., পাল বংশ, Pala Dynasty, Charyapad) to pull together all connected facts across every subject with exact book &amp; page references.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Pala Dynasty, পাল বংশ, Paul Dynasty, Charyapad…"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setMultiOnly((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors ${
              multiOnly
                ? "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-200"
                : "bg-white border-slate-300 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Multi-subject only
          </button>
        </div>

        {loading ? (
          <div className="flex h-40 items-center justify-center text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading concepts…
          </div>
        ) : concepts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
            No matching concepts found yet. Upload a few book pages to populate Revision Mode!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {concepts.map((c) => (
              <Link
                key={c.id}
                href={`/revise/${c.id}`}
                className="group rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-600 bg-white dark:bg-slate-900 p-4 transition-colors shadow-xs flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 text-base leading-snug">
                      {formatBilingualLabel(c.name_en, c.name_bn)}
                    </h2>
                    {c.subject_count > 1 && (
                      <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        {c.subject_count} subjects
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {CATEGORY_LABELS[c.category] ?? c.category} · {c.fact_count} facts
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
                      className="inline-flex items-center gap-1 rounded-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2 py-0.5 text-[10px] font-medium"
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
