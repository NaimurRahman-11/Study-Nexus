"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MarkdownNote } from "@/components/MarkdownNote";
import {
  SourcePreviewDrawer,
  type PreviewSource,
} from "@/components/SourcePreviewDrawer";
import { CATEGORY_LABELS, CONFIDENCE_LEVELS, type ConfidenceLevel } from "@/lib/constants";
import { formatBilingualLabel, formatRelationLabel } from "@/lib/normalize";
import type { FactWithSource, RevisionPayload } from "@/lib/types";

export default function ConceptRevisionPage() {
  const params = useParams<{ id: string }>();
  const conceptId = params.id;

  const [data, setData] = useState<RevisionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [hideMode, setHideMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [synthesizing, setSynthesizing] = useState(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [savingConf, setSavingConf] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/concepts/${conceptId}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) throw new Error(json.error || "Failed to load concept");
        setData(json);
        setSummaryText(json.concept.cached_summary ?? null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conceptId]);

  function openFactSource(fact: FactWithSource) {
    setPreview({
      bookTitle: fact.book_title,
      pageNumber: fact.page_number,
      subjectName: fact.subject_name,
      subjectColor: fact.subject_color,
      storagePath: fact.storage_path,
      mimeType: fact.mime_type,
      excerpt: fact.excerpt,
      statement: fact.statement,
    });
  }

  function toggleReveal(id: string) {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function updateConfidence(confidence: ConfidenceLevel) {
    if (!data) return;
    setSavingConf(true);
    try {
      const res = await fetch(`/api/concepts/${conceptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confidence, markRevised: true }),
      });
      const json = await res.json();
      if (res.ok && json.concept) {
        setData({ ...data, concept: json.concept });
      }
    } finally {
      setSavingConf(false);
    }
  }

  async function generateUnifiedNote(force = false) {
    setSynthesizing(true);
    try {
      const res = await fetch(
        `/api/concepts/${conceptId}/synthesize${force ? "?force=true" : ""}`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to synthesize note");
      setSummaryText(json.summary);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not generate note");
    } finally {
      setSynthesizing(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6 max-w-4xl mx-auto">
        <Link
          href="/revise"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Concepts
        </Link>

        {loading && (
          <div className="flex h-48 items-center justify-center text-slate-500 gap-2 text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Gathering connected facts across subjects…
          </div>
        )}

        {error && (
          <div className="surface-card border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* Concept Header Card */}
            <div className="surface-card p-5 sm:p-7 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {CATEGORY_LABELS[data.concept.category] ?? data.concept.category}
                    </span>
                    {data.factsBySubject.length > 1 && (
                      <span className="rounded-full bg-amber-100 dark:bg-amber-900/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                        Connected across {data.factsBySubject.length} subjects
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {formatBilingualLabel(data.concept.name_en, data.concept.name_bn)}
                  </h1>
                  {data.concept.aliases.length > 0 && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      Also known as: {data.concept.aliases.join(" · ")}
                    </p>
                  )}
                </div>

                {/* Confidence Selector */}
                <div className="grid grid-cols-3 sm:flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 w-full sm:w-auto shrink-0">
                  {CONFIDENCE_LEVELS.map((lvl) => {
                    const active = data.concept.confidence === lvl;
                    return (
                      <button
                        key={lvl}
                        disabled={savingConf}
                        onClick={() => updateConfidence(lvl)}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize transition-all ${
                          active
                            ? lvl === "mastered"
                              ? "bg-emerald-600 text-white shadow-sm"
                              : lvl === "learning"
                              ? "bg-amber-500 text-white shadow-sm"
                              : "bg-slate-700 text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  onClick={() => generateUnifiedNote(false)}
                  disabled={synthesizing}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2.5 text-xs font-semibold shadow-sm active:scale-95 transition-all disabled:opacity-60"
                >
                  {synthesizing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {summaryText ? "View Cached Note" : "Synthesize Unified Note"}
                </button>

                {summaryText && (
                  <button
                    onClick={() => generateUnifiedNote(true)}
                    disabled={synthesizing}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                )}

                <button
                  onClick={() => {
                    setHideMode((v) => !v);
                    setRevealedIds(new Set());
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all active:scale-95 ${
                    hideMode
                      ? "border-purple-400 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {hideMode ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {hideMode ? "Recall ON" : "Active Recall"}
                </button>

                <button
                  onClick={() => updateConfidence(data.concept.confidence)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Mark Revised
                </button>
              </div>
            </div>

            {/* Unified Cached AI Revision Note */}
            {summaryText && (
              <div className="rounded-3xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/65 dark:bg-emerald-950/25 backdrop-blur p-5 sm:p-6 shadow-sm">
                <h2 className="text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 mb-2">
                  <Sparkles className="h-4 w-4" />
                  Unified Revision Sheet (Cited &amp; Cached)
                </h2>
                <MarkdownNote content={summaryText} />
              </div>
            )}

            {/* Direct Facts Grouped by Subject */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-emerald-600" />
                Direct Facts by Subject ({data.directFacts.length})
              </h2>

              {data.factsBySubject.length === 0 ? (
                <p className="text-sm text-slate-500">No direct facts attached yet.</p>
              ) : (
                data.factsBySubject.map((group) => (
                  <section key={group.subject.id} className="surface-card overflow-hidden">
                    <div
                      className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-800 bg-white/50 dark:bg-slate-950/40"
                      style={{ borderLeftWidth: 4, borderLeftColor: group.subject.color }}
                    >
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {group.subject.name}
                        {group.subject.name_bn && (
                          <span className="ml-2 font-normal text-slate-500 hidden sm:inline">
                            · {group.subject.name_bn}
                          </span>
                        )}
                      </div>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {group.facts.length}
                      </span>
                    </div>

                    <ul className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                      {group.facts.map((fact) => {
                        const hidden = hideMode && !revealedIds.has(fact.id);
                        return (
                          <li key={fact.id} className="px-5 py-4 space-y-2.5">
                            <div
                              onClick={() => hidden && toggleReveal(fact.id)}
                              className={`text-sm leading-relaxed transition-all ${
                                hidden
                                  ? "blur-sm select-none cursor-pointer bg-slate-100 dark:bg-slate-800/80 rounded-xl px-3 py-2"
                                  : "text-slate-800 dark:text-slate-100"
                              }`}
                            >
                              {fact.statement}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => openFactSource(fact)}
                                className="citation-chip bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-emerald-950/70 dark:hover:text-emerald-300 border border-slate-200/80 dark:border-slate-700 active:scale-95 transition-all"
                              >
                                <FileText className="h-3 w-3" />
                                {fact.book_title} — p. {fact.page_number}
                              </button>
                              {fact.importance >= 4 && (
                                <span className="rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900 px-2.5 py-0.5 text-[10px] font-bold">
                                  High Yield
                                </span>
                              )}
                              {hidden && (
                                <button
                                  onClick={() => toggleReveal(fact.id)}
                                  className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                                >
                                  Tap to reveal
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
              )}
            </div>

            {/* 1-Hop Connected Concepts */}
            {data.connectedConcepts.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Link2 className="h-5 w-5 text-amber-500" />
                  Connected Concepts ({data.connectedConcepts.length})
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.connectedConcepts.map((item) => (
                    <div key={item.concept.id} className="surface-card p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider font-bold text-amber-600 dark:text-amber-400">
                            {item.direction === "outgoing" ? "→" : "←"}{" "}
                            {formatRelationLabel(item.relation_label)}
                          </div>
                          <Link
                            href={`/revise/${item.concept.id}`}
                            className="font-bold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400 text-base"
                          >
                            {formatBilingualLabel(item.concept.name_en, item.concept.name_bn)}
                          </Link>
                        </div>
                        <Link
                          href={`/revise/${item.concept.id}`}
                          className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Open →
                        </Link>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {item.subjects.map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 px-2 py-0.5 text-[10px]"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.name}
                          </span>
                        ))}
                      </div>

                      {item.facts.length > 0 && (
                        <ul className="space-y-2.5 border-t border-slate-200/70 dark:border-slate-800 pt-3">
                          {item.facts.slice(0, 3).map((f) => (
                            <li
                              key={f.id}
                              className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5"
                            >
                              <p className="leading-relaxed">{f.statement}</p>
                              <button
                                onClick={() => openFactSource(f)}
                                className="citation-chip bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600 active:scale-95 transition-all"
                              >
                                <FileText className="h-2.5 w-2.5" />
                                {f.book_title} — p. {f.page_number}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <SourcePreviewDrawer source={preview} onClose={() => setPreview(null)} />
    </AppShell>
  );
}
