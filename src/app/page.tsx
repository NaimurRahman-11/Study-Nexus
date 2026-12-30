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
  Loader2,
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
        if (!cancelled && json) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load dashboard");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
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
      if (res.ok) await loadDashboard();
    } finally {
      setBusyMergeId(null);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Study Hub
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Upload book pages and connect facts across all 10 exam subjects with exact citations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/upload"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition-colors"
            >
              <UploadCloud className="h-4 w-4" />
              Upload Pages
            </Link>
            <Link
              href="/revise"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              <BookOpen className="h-4 w-4" />
              Revision Mode
            </Link>
          </div>
        </div>

        {loading && (
          <div className="flex h-48 items-center justify-center text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading your study graph…
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
            <div className="font-semibold mb-1">Setup check needed</div>
            <p>{error}</p>
            <p className="mt-2 text-xs opacity-80">
              Make sure `.env.local` has your Supabase keys and you ran `supabase/migrations/001_initial_schema.sql`.
            </p>
          </div>
        )}

        {data && (
          <>
            {/* Stats Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[
                { label: "Books", value: data.stats.books, icon: BookOpen, color: "text-blue-600" },
                { label: "Pages Read", value: data.stats.pages, icon: FileText, color: "text-emerald-600" },
                { label: "Atomic Facts", value: data.stats.facts, icon: Sparkles, color: "text-purple-600" },
                { label: "Cross-Subject Links", value: data.stats.crossSubjectLinks, icon: Network, color: "text-amber-600" },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {stat.label}
                      </span>
                      <Icon className={`h-4 w-4 ${stat.color}`} />
                    </div>
                    <div className="text-2xl font-bold text-slate-900 dark:text-white">
                      {stat.value}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Suggested Bilingual / Alias Merges */}
            {data.mergeSuggestions.length > 0 && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-5 space-y-3">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold text-sm">
                  <GitMerge className="h-4 w-4" />
                  Confirm Possible Cross-Subject Matches ({data.mergeSuggestions.length})
                </div>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  These concepts look very similar across spellings or languages (e.g., &ldquo;Paul Dynasty&rdquo; vs &ldquo;পাল বংশ&rdquo;). Merge them to connect all their facts together.
                </p>
                <div className="space-y-2">
                  {data.mergeSuggestions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/50 p-3"
                    >
                      <div className="text-sm">
                        <span className="font-semibold">
                          {formatBilingualLabel(s.concept_a.name_en, s.concept_a.name_bn)}
                        </span>
                        <span className="mx-2 text-slate-400">↔</span>
                        <span className="font-semibold">
                          {formatBilingualLabel(s.concept_b.name_en, s.concept_b.name_bn)}
                        </span>
                        <span className="ml-2 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                          {Math.round(s.similarity * 100)}% match
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={busyMergeId === s.id}
                          onClick={() => handleMergeAction(s.id, "accept")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Same — Merge
                        </button>
                        <button
                          disabled={busyMergeId === s.id}
                          onClick={() => handleMergeAction(s.id, "reject")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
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

            {/* Most Connected Concepts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-slate-900 dark:text-white">
                    Most Connected Concepts
                  </h2>
                  <Link
                    href="/revise"
                    className="text-xs font-semibold text-emerald-600 hover:underline flex items-center gap-1"
                  >
                    Browse all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.topConnected.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
                    <UploadCloud className="mx-auto h-8 w-8 text-slate-400 mb-2" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Your study graph is ready to grow
                    </p>
                    <p className="text-xs text-slate-500 mt-1 mb-4">
                      Upload a screenshot of Charyapad from Bengali Literature, then a page about Pala Dynasty from Bangladesh Affairs to watch StudyNexus link them automatically.
                    </p>
                    <Link
                      href="/upload"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-semibold"
                    >
                      Upload your first page
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.topConnected.map((c) => (
                      <Link
                        key={c.id}
                        href={`/revise/${c.id}`}
                        className="group rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700 p-3.5 transition-colors bg-slate-50/50 dark:bg-slate-950/50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                            {formatBilingualLabel(c.name_en, c.name_bn)}
                          </div>
                          {c.subject_count > 1 && (
                            <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                              {c.subject_count} subjects
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {c.subjects.map((s) => (
                            <span
                              key={s.id}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              {s.name}
                            </span>
                          ))}
                        </div>
                        <div className="mt-2 text-[11px] text-slate-500">
                          {c.fact_count} facts · Last revised {formatRelativeDate(c.last_revised_at)}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Uploads */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-slate-900 dark:text-white">Recent Pages</h2>
                  <Link
                    href="/library"
                    className="text-xs font-semibold text-emerald-600 hover:underline"
                  >
                    Library
                  </Link>
                </div>

                {data.recentPages.length === 0 ? (
                  <p className="text-xs text-slate-500">No pages uploaded yet.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {data.recentPages.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-slate-800 p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {p.book.title} · p. {p.page_number}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: p.book.subject.color }}
                            />
                            <span className="truncate">{p.book.subject.name}</span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            p.status === "done"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : p.status === "failed"
                              ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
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

            {/* 10 Seeded Subjects Overview */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold text-slate-900 dark:text-white">
                  Your Subjects ({data.subjects.length})
                </h2>
                <Link
                  href="/graph"
                  className="text-xs font-semibold text-emerald-600 hover:underline flex items-center gap-1"
                >
                  Open Knowledge Graph <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.subjects.map((s) => (
                  <Link
                    key={s.id}
                    href={`/revise?subjectId=${s.id}`}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-emerald-400 px-3 py-1.5 text-xs font-medium transition-colors"
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                    {s.name_bn && (
                      <span className="text-slate-400 hidden sm:inline">· {s.name_bn}</span>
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
