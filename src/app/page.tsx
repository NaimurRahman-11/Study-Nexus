"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  GitMerge,
  Network,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { formatBilingualLabel } from "@/lib/normalize";
import { formatRelativeDate } from "@/lib/utils";
import type { ConceptSummary, MergeSuggestionItem, Subject } from "@/lib/types";

interface DashboardData {
  stats: {
    books: number;
    pages: number;
    facts: number;
    concepts: number;
    crossSubjectLinks: number;
    multiSubjectConcepts: number;
  };
  subjects: Subject[];
  topConnected: ConceptSummary[];
  mergeSuggestions: MergeSuggestionItem[];
  recentPages: Array<{
    id: string;
    page_number: number;
    status: string;
    error_message: string | null;
    created_at: string;
    book: { id: string; title: string; subject: { id: string; name: string; color: string } };
  }>;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="surface-card h-24 p-4" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="surface-card lg:col-span-2 h-64" />
        <div className="surface-card h-64" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyMergeId, setBusyMergeId] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dashboard");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    // Instant 0ms render from cached dashboard snapshot while refreshing fresh data
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const cached = localStorage.getItem("studynexus-dashboard-v1");
        if (cached) {
          const parsed = JSON.parse(cached) as DashboardData;
          if (parsed?.stats) {
            setData(parsed);
            setLoading(false);
          }
        }
      } catch {
        // Ignore corrupt cache
      }
      fetch("/api/dashboard")
        .then(async (res) => {
          if (res.status === 401) {
            router.push("/login");
            return null;
          }
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
          return json;
        })
        .then((json) => {
          if (!cancelled && json) {
            setData(json);
            try {
              localStorage.setItem("studynexus-dashboard-v1", JSON.stringify(json));
            } catch {
              // Ignore quota errors
            }
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not load dashboard");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleMergeAction(suggestionId: string, action: "accept" | "reject") {
    setBusyMergeId(suggestionId);
    try {
      const res = await fetch("/api/concepts/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ suggestionId, action }),
      });
      if (res.ok) {
        try {
          localStorage.removeItem("studynexus-dashboard-v1");
        } catch {
          // Ignore
        }
        await loadDashboard();
      }
    } finally {
      setBusyMergeId(null);
    }
  }

  async function handleDismissAllMerges() {
    setBusyMergeId("__all__");
    try {
      const res = await fetch("/api/concepts/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject_all" }),
      });
      if (res.ok) {
        try {
          localStorage.removeItem("studynexus-dashboard-v1");
        } catch {
          // Ignore
        }
        await loadDashboard();
      }
    } finally {
      setBusyMergeId(null);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Hero Welcome Banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 p-6 sm:p-7 text-white shadow-xl shadow-emerald-900/15">
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -left-8 -bottom-16 h-40 w-40 rounded-full bg-cyan-300/15 blur-2xl" />

          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                <Sparkles className="h-3 w-3" /> Cross-Subject Study Hub
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Revise smarter, connected.
              </h1>
              <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                Snap book pages in Bengali or English — StudyNexus links overlapping facts across all 10 subjects with exact book &amp; page citations.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/upload"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 px-4 py-2.5 text-sm font-semibold shadow-sm active:scale-[0.98] transition-all flex-1 sm:flex-none"
              >
                <UploadCloud className="h-4 w-4" />
                Upload Pages
              </Link>
              <Link
                href="/revise"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white px-4 py-2.5 text-sm font-semibold active:scale-[0.98] transition-all flex-1 sm:flex-none"
              >
                <BookOpen className="h-4 w-4" />
                Revise
              </Link>
              <Link
                href="/graph"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3.5 py-2.5 text-sm font-semibold active:scale-[0.98] transition-all"
              >
                <Network className="h-4 w-4" />
                <span className="hidden sm:inline">Graph</span>
              </Link>
            </div>
          </div>
        </section>

        {loading && <DashboardSkeleton />}

        {error && (
          <div className="surface-card border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
            <div className="font-semibold mb-1">Database setup check needed</div>
            <p>{error}</p>
            <p className="mt-2 text-xs opacity-80">
              Make sure you ran <code>supabase/migrations/001_initial_schema.sql</code> in Supabase&apos;s SQL Editor.
            </p>
          </div>
        )}

        {data && (
          <>
            {/* Stats Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[
                {
                  label: "Books",
                  value: data.stats.books,
                  icon: BookOpen,
                  tint: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400",
                },
                {
                  label: "Pages Read",
                  value: data.stats.pages,
                  icon: FileText,
                  tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
                },
                {
                  label: "Atomic Facts",
                  value: data.stats.facts,
                  icon: Sparkles,
                  tint: "bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400",
                },
                {
                  label: "Cross-Subject Links",
                  value: data.stats.crossSubjectLinks,
                  icon: Network,
                  tint: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
                },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="surface-card p-4 sm:p-5 flex items-center justify-between gap-3 transition-transform hover:-translate-y-0.5"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {stat.label}
                      </div>
                      <div className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {stat.value}
                      </div>
                    </div>
                    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${stat.tint}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Suggested Bilingual / Alias Merges */}
            {data.mergeSuggestions.length > 0 && (
              <div className="rounded-3xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 backdrop-blur p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-sm">
                    <GitMerge className="h-4 w-4" />
                    Possible Duplicate Aliases ({data.mergeSuggestions.length})
                  </div>
                  <button
                    type="button"
                    disabled={busyMergeId === "__all__"}
                    onClick={handleDismissAllMerges}
                    className="rounded-xl border border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-slate-900/80 hover:bg-amber-100 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 disabled:opacity-50"
                  >
                    Dismiss All
                  </button>
                </div>
                <p className="text-xs text-amber-800/85 dark:text-amber-300/80">
                  Only click <strong>Merge</strong> if both sides are the <strong>exact same entity</strong> (e.g., &ldquo;Pala Dynasty&rdquo; vs &ldquo;Paul Dynasty&rdquo;). Click <strong>Different</strong> for separate people, poets, or places!
                </p>
                <div className="space-y-2.5">
                  {data.mergeSuggestions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-amber-200/80 dark:border-amber-900/60 p-3.5 shadow-xs"
                    >
                      <div className="text-sm flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatBilingualLabel(s.concept_a.name_en, s.concept_a.name_bn)}
                        </span>
                        <span className="text-slate-400">↔</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatBilingualLabel(s.concept_b.name_en, s.concept_b.name_bn)}
                        </span>
                        <span className="rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                          {Math.round(s.similarity * 100)}% match
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={busyMergeId === s.id}
                          onClick={() => handleMergeAction(s.id, "accept")}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold active:scale-95 transition-all disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Merge
                        </button>
                        <button
                          disabled={busyMergeId === s.id}
                          onClick={() => handleMergeAction(s.id, "reject")}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Different
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Main Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Most Connected Concepts */}
              <div className="surface-card lg:col-span-2 p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-base text-slate-900 dark:text-white">
                    Most Connected Concepts
                  </h2>
                  <Link
                    href="/revise"
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                  >
                    Browse all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.topConnected.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-8 sm:p-10 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mb-3">
                      <UploadCloud className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Your study graph is ready to grow
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 mb-5 max-w-sm mx-auto leading-relaxed">
                      Upload a screenshot of Charyapad from Bengali Literature, then a page about Pala Dynasty from Bangladesh Affairs to watch them link automatically.
                    </p>
                    <Link
                      href="/upload"
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-5 py-2.5 text-xs font-semibold shadow-sm active:scale-95 transition-all"
                    >
                      <UploadCloud className="h-4 w-4" />
                      Upload your first page
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.topConnected.map((c) => (
                      <Link
                        key={c.id}
                        href={`/revise/${c.id}`}
                        className="group rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600 bg-white/70 dark:bg-slate-950/60 p-4 transition-all hover:-translate-y-0.5 hover:shadow-md flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 leading-snug">
                              {formatBilingualLabel(c.name_en, c.name_bn)}
                            </div>
                            {c.subject_count > 1 && (
                              <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                                {c.subject_count} subj
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {c.subjects.map((s) => (
                              <span
                                key={s.id}
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: s.color }}
                                />
                                {s.name}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                          <span>{c.fact_count} facts</span>
                          <span>Revised {formatRelativeDate(c.last_revised_at)}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Pages */}
              <div className="surface-card p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-base text-slate-900 dark:text-white">
                    Recent Pages
                  </h2>
                  <Link
                    href="/library"
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Library
                  </Link>
                </div>

                {data.recentPages.length === 0 ? (
                  <div className="rounded-xl bg-slate-50/70 dark:bg-slate-950/40 p-5 text-center text-xs text-slate-500">
                    No pages uploaded yet.
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {data.recentPages.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/50 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {p.book.title} · p. {p.page_number}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: p.book.subject.color }}
                            />
                            <span className="truncate">{p.book.subject.name}</span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            p.status === "done"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                              : p.status === "failed"
                              ? "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {p.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* 10 Subjects Overview */}
            <div className="surface-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Your Subjects ({data.subjects.length})
                </h2>
                <Link
                  href="/library"
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                >
                  Manage <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
                {data.subjects.map((s) => (
                  <Link
                    key={s.id}
                    href={`/revise?subjectId=${s.id}`}
                    className="shrink-0 inline-flex items-center gap-2 rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-white/80 dark:bg-slate-950/70 hover:border-emerald-400 dark:hover:border-emerald-600 px-3.5 py-2 text-xs font-medium active:scale-95 transition-all"
                  >
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                    {s.name_bn && (
                      <span className="text-slate-400 dark:text-slate-500 hidden md:inline">
                        · {s.name_bn}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
