"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FolderTree,
  LayoutGrid,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CATEGORY_LABELS } from "@/lib/constants";
import { formatBilingualLabel } from "@/lib/normalize";
import type { ConceptSummary, Subject } from "@/lib/types";

interface TreeTopic {
  id: string;
  title_en: string;
  title_bn?: string;
  fact_count: number;
  concepts: Array<{ id: string; name_en: string; name_bn: string | null; fact_count: number }>;
}

interface TreeSection {
  id: string;
  title_en: string;
  title_bn?: string;
  fact_count: number;
  topics: TreeTopic[];
}

interface TreeSubject {
  subject: Subject;
  total_facts: number;
  concept_count: number;
  concepts: Array<{
    id: string;
    name_en: string;
    name_bn: string | null;
    category: string;
    fact_count: number;
    subject_count: number;
  }>;
  sections: TreeSection[];
}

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
      </div>

      <div className="flex flex-wrap gap-1.5">
        {c.subjects.map((s) => (
          <span
            key={s.id}
            className="inline-flex items-center gap-1 rounded-full bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 px-2 py-0.5 text-[10px] font-medium"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color }} />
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

  const [viewMode, setViewMode] = useState<"tree" | "all">("tree");
  const [tree, setTree] = useState<TreeSubject[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [openSubjects, setOpenSubjects] = useState<Set<string>>(
    initialSubject ? new Set([initialSubject]) : new Set()
  );
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(["bn-grammar", "bn-literature"]));

  const [concepts, setConcepts] = useState<ConceptSummary[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [multiOnly, setMultiOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const cached = localStorage.getItem("studynexus-syllabus-tree-v1");
        if (cached) {
          const parsed = JSON.parse(cached) as TreeSubject[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTree(parsed);
            if (!initialSubject) {
              const withFacts = parsed.find((r) => r.total_facts > 0) ?? parsed[0];
              setOpenSubjects(new Set([withFacts.subject.id]));
            }
            setTreeLoading(false);
          }
        }
      } catch {
        // Ignore corrupt cache
      }
      fetch("/api/syllabus")
        .then((r) => r.json())
        .then((json) => {
          if (cancelled) return;
          const rows: TreeSubject[] = json.tree ?? [];
          setTree(rows);
          if (rows.length > 0) {
            try {
              localStorage.setItem("studynexus-syllabus-tree-v1", JSON.stringify(rows));
            } catch {
              // Ignore quota errors
            }
          }
          if (!initialSubject && rows.length > 0) {
            const withFacts = rows.find((r) => r.total_facts > 0) ?? rows[0];
            setOpenSubjects((prev) => (prev.size > 0 ? prev : new Set([withFacts.subject.id])));
          }
        })
        .finally(() => {
          if (!cancelled) setTreeLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [initialSubject]);

  useEffect(() => {
    if (viewMode !== "all") return;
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
  }, [viewMode, query, subjectId, multiOnly]);

  function toggleSubject(id: string) {
    setOpenSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSection(id: string) {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const q = query.trim().toLowerCase();

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <FolderTree className="h-5 w-5" />
              </span>
              BCS Topic Tree
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Navigate by official BCS Syllabus: Subject → Section → Topic (e.g., বাংলা ভাষা ও সাহিত্য → বাংলা ভাষা ও ব্যাকরণ → সন্ধি).
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-1 self-start">
            <button
              onClick={() => setViewMode("tree")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                viewMode === "tree"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <FolderTree className="h-3.5 w-3.5" /> Syllabus Tree
            </button>
            <button
              onClick={() => setViewMode("all")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                viewMode === "all"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> All Topics
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="surface-card p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search সন্ধি, Shondhi, চর্যাপদ, Charyapad, Pala Dynasty…"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
              />
            </div>

            {viewMode === "all" && (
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
            )}
          </div>

          {viewMode === "all" && subjects.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar sm:flex-wrap sm:overflow-visible">
              <button
                onClick={() => setSubjectId("")}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold border ${
                  !subjectId
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                    : "bg-white/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                All subjects
              </button>
              {subjects.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSubjectId(subjectId === s.id ? "" : s.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium border ${
                    subjectId === s.id
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                      : "bg-white/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.name_bn || s.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* SYLLABUS TREE VIEW */}
        {viewMode === "tree" && (
          <div className="space-y-3">
            {treeLoading ? (
              <div className="flex h-40 items-center justify-center text-slate-500 gap-2 text-sm">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                Building your BCS syllabus tree…
              </div>
            ) : (
              tree.map((node) => {
                const isOpen = openSubjects.has(node.subject.id) || Boolean(q);
                const matchesSearch =
                  !q ||
                  node.subject.name.toLowerCase().includes(q) ||
                  (node.subject.name_bn ?? "").toLowerCase().includes(q) ||
                  node.sections.some((sec) =>
                    sec.topics.some(
                      (t) =>
                        t.title_en.toLowerCase().includes(q) ||
                        (t.title_bn ?? "").toLowerCase().includes(q)
                    )
                  ) ||
                  node.concepts.some(
                    (c) =>
                      c.name_en.toLowerCase().includes(q) ||
                      (c.name_bn ?? "").toLowerCase().includes(q)
                  );

                if (!matchesSearch) return null;

                return (
                  <div key={node.subject.id} className="surface-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleSubject(node.subject.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      style={{ borderLeftWidth: 4, borderLeftColor: node.subject.color }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                            {node.subject.name_bn || node.subject.name}
                          </div>
                          {node.subject.name_bn && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {node.subject.name}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5">
                        {node.total_facts > 0 && (
                          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            {node.total_facts} notes
                          </span>
                        )}
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {node.concept_count} topics
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-4 sm:px-6 py-4 space-y-4">
                        {/* Subject -> Section -> Official Topics */}
                        {node.sections.map((sec) => {
                          const secOpen = openSections.has(sec.id) || Boolean(q) || sec.fact_count > 0;
                          const visibleTopics = sec.topics.filter(
                            (t) =>
                              !q ||
                              t.title_en.toLowerCase().includes(q) ||
                              (t.title_bn ?? "").toLowerCase().includes(q) ||
                              t.concepts.some(
                                (c) =>
                                  c.name_en.toLowerCase().includes(q) ||
                                  (c.name_bn ?? "").toLowerCase().includes(q)
                              )
                          );

                          if (q && visibleTopics.length === 0) return null;

                          return (
                            <div key={sec.id} className="space-y-2">
                              <button
                                type="button"
                                onClick={() => toggleSection(sec.id)}
                                className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                              >
                                {secOpen ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {sec.title_bn ? `${sec.title_bn} · ` : ""}
                                  {sec.title_en}
                                </span>
                                {sec.fact_count > 0 && (
                                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                    {sec.fact_count}
                                  </span>
                                )}
                              </button>

                              {secOpen && (
                                <div className="ml-2 pl-4 border-l-2 border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {visibleTopics.map((topic) => {
                                    const hasData =
                                      topic.fact_count > 0 || topic.concepts.length > 0;
                                    // Always open the dedicated Topic Hand-Note page (never hijack to /upload!)
                                    const href = `/revise/topic/${topic.id}`;

                                    return (
                                      <Link
                                        key={topic.id}
                                        href={href}
                                        className={`group rounded-xl border p-3 transition-all ${
                                          hasData
                                            ? "border-emerald-300/80 dark:border-emerald-800/70 bg-white dark:bg-slate-900 hover:border-emerald-500 shadow-xs"
                                            : "border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40 hover:border-emerald-400/60"
                                        }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <div
                                              className={`text-xs font-bold leading-snug ${
                                                hasData
                                                  ? "text-slate-900 dark:text-white group-hover:text-emerald-600"
                                                  : "text-slate-700 dark:text-slate-300 group-hover:text-emerald-600"
                                              }`}
                                            >
                                              {topic.title_bn || topic.title_en}
                                            </div>
                                            {topic.title_bn && (
                                              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                                {topic.title_en}
                                              </div>
                                            )}
                                          </div>
                                          {hasData ? (
                                            <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                              {Math.max(
                                                topic.fact_count,
                                                topic.concepts.reduce((s, c) => s + c.fact_count, 0)
                                              )}
                                            </span>
                                          ) : (
                                            <span className="shrink-0 text-[10px] text-slate-400 group-hover:text-emerald-500">
                                              Open
                                            </span>
                                          )}
                                        </div>
                                      </Link>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* Collected Concepts under this subject */}
                        {node.concepts.length > 0 && (
                          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                              <BookOpen className="h-3.5 w-3.5" />
                              Your Collected Topics in {node.subject.name_bn || node.subject.name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {node.concepts.map((c) => (
                                <Link
                                  key={c.id}
                                  href={`/revise/${c.id}`}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                                >
                                  <span>{formatBilingualLabel(c.name_en, c.name_bn)}</span>
                                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                                    {c.fact_count}
                                  </span>
                                  {c.subject_count > 1 && (
                                    <Sparkles className="h-3 w-3 text-amber-500" />
                                  )}
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* FLAT ALL-TOPICS VIEW */}
        {viewMode === "all" && (
          <>
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 animate-pulse">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="surface-card h-32 p-4" />
                ))}
              </div>
            ) : concepts.length === 0 ? (
              <div className="surface-card border-dashed p-10 text-center text-sm text-slate-500">
                No matching topics collected yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {concepts.map((c) => (
                  <ConceptCard key={c.id} c={c} />
                ))}
              </div>
            )}
          </>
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
