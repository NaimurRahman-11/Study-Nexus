"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConceptPeekDrawer, type PeekEntry } from "@/components/ConceptPeekDrawer";
import { MarkdownNote, type LinkableConcept } from "@/components/MarkdownNote";
import { ReferenceImagesGallery } from "@/components/ReferenceImagesGallery";
import {
  SourcePreviewDrawer,
  type PreviewSource,
} from "@/components/SourcePreviewDrawer";
import { TopicFigureCard } from "@/components/TopicFigureCard";
import { CATEGORY_LABELS, CONFIDENCE_LEVELS, type ConfidenceLevel } from "@/lib/constants";
import { filterLinkTerms, formatBilingualLabel, isHighValueLinkEntity } from "@/lib/normalize";
import type { ConnectedConceptItem, FactWithSource, RevisionPayload } from "@/lib/types";

type RailFilter = "all" | "cross" | "person" | "other";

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
  const [mobileTab, setMobileTab] = useState<"focus" | "related">("focus");
  const [railFilter, setRailFilter] = useState<RailFilter>("all");
  const [peekedIds, setPeekedIds] = useState<Set<string>>(new Set());
  const [peekStack, setPeekStack] = useState<PeekEntry[]>([]);
  const [allConceptsList, setAllConceptsList] = useState<LinkableConcept[]>([]);
  const [editingFactId, setEditingFactId] = useState<string | null>(null);
  const [editingStatement, setEditingStatement] = useState("");
  const [savingFact, setSavingFact] = useState(false);

  async function saveFactEdit(factId: string) {
    if (!editingStatement.trim() || !data) return;
    setSavingFact(true);
    try {
      const res = await fetch(`/api/facts/${factId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statement: editingStatement.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not save edit.");
      const updated = json.fact.statement as string;
      setData({
        ...data,
        directFacts: data.directFacts.map((f) =>
          f.id === factId ? { ...f, statement: updated } : f
        ),
        factsBySubject: data.factsBySubject.map((g) => ({
          ...g,
          facts: g.facts.map((f) => (f.id === factId ? { ...f, statement: updated } : f)),
          books: g.books.map((b) => ({
            ...b,
            facts: b.facts.map((f) => (f.id === factId ? { ...f, statement: updated } : f)),
          })),
        })),
      });
      setEditingFactId(null);
      setEditingStatement("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save edit.");
    } finally {
      setSavingFact(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/concepts/${conceptId}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) throw new Error(json.error || "Failed to load concept");
        setData(json);
        setSummaryText(json.concept.cached_summary ?? null);

        // ONLY link high-value connected entities (People, Dynasties, Texts, Places, Events, Cross-Subject)
        // — never spam links on generic words across the entire database!
        const curated: LinkableConcept[] = ((json.connectedConcepts ?? []) as ConnectedConceptItem[])
          .filter((item) =>
            isHighValueLinkEntity(
              item.concept.category,
              item.concept.name_en,
              item.concept.name_bn,
              item.is_cross_subject
            )
          )
          .slice(0, 12)
          .map((item) => ({
            id: item.concept.id,
            label: formatBilingualLabel(item.concept.name_en, item.concept.name_bn),
            terms: filterLinkTerms([
              item.concept.name_en,
              item.concept.name_bn,
              ...(item.concept.aliases ?? []),
            ]),
          }))
          .filter((c) => c.terms.length > 0);
        setAllConceptsList(curated);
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

  function openPeekConcept(id: string, label: string) {
    setPeekStack((prev) => {
      const existingIdx = prev.findIndex((e) => e.id === id);
      if (existingIdx >= 0) return prev.slice(0, existingIdx + 1);
      return [...prev, { id, label }];
    });
  }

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
      highlightBbox: fact.highlight_bbox ?? null,
    });
  }

  function handleInlineCitationClick(bookTitle: string, pageNumber: number) {
    if (!data) return;
    const pool = [
      ...data.directFacts,
      ...data.connectedConcepts.flatMap((c) => c.facts),
    ];
    const match =
      pool.find(
        (f) =>
          f.book_title.toLowerCase() === bookTitle.toLowerCase() &&
          f.page_number === pageNumber
      ) ??
      pool.find((f) => f.page_number === pageNumber);
    if (match) {
      openFactSource(match);
    }
  }

  function toggleReveal(id: string) {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePeek(id: string) {
    setPeekedIds((prev) => {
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

  // Only show genuinely valuable connected cards in the side rail (filter out generic filler noise)
  const allSuggestions: ConnectedConceptItem[] = (data?.connectedConcepts ?? []).filter((item) =>
    isHighValueLinkEntity(
      item.concept.category,
      item.concept.name_en,
      item.concept.name_bn,
      item.is_cross_subject
    )
  );
  const filteredSuggestions = allSuggestions.filter((item) => {
    if (railFilter === "cross") return item.is_cross_subject;
    if (railFilter === "person") return item.concept.category === "person";
    if (railFilter === "other") {
      return ["dynasty", "place", "event", "text"].includes(item.concept.category);
    }
    return true;
  });

  const topTeaserNames = allSuggestions
    .slice(0, 2)
    .map((s) => s.concept.name_bn || s.concept.name_en);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/revise"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Topic Collections
          </Link>

          {data?.clusterStats && (
            <div className="hidden sm:flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-2.5 py-1">
                <Layers className="h-3 w-3 text-emerald-600" />
                {data.clusterStats.totalBooks} book(s)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-2.5 py-1">
                <Link2 className="h-3 w-3 text-amber-500" />
                {data.clusterStats.totalConnectedTopics} linked
              </span>
            </div>
          )}
        </div>

        {loading && (
          <div className="flex h-48 items-center justify-center text-slate-500 gap-2 text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Gathering your topic cluster &amp; linked books…
          </div>
        )}

        {error && (
          <div className="surface-card border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* Mobile Segmented Tab Switcher (Focus vs Linked Cards) */}
            <div className="grid grid-cols-2 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 p-1 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileTab("focus")}
                className={`rounded-xl py-2.5 text-xs font-bold transition-all ${
                  mobileTab === "focus"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Current Topic ({data.directFacts.length})
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("related")}
                className={`rounded-xl py-2.5 text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  mobileTab === "related"
                    ? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Related Cards ({allSuggestions.length})
              </button>
            </div>

            {/* Two-Column Organized Workspace: Focus Topic (Left) + Linked Suggestion Cards (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* MAIN FOCUS COLUMN */}
              <div
                className={`lg:col-span-8 space-y-5 ${
                  mobileTab === "related" ? "hidden lg:block" : "block"
                }`}
              >
                {/* Topic Header Card */}
                <div className="surface-card p-5 sm:p-7 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {CATEGORY_LABELS[data.concept.category] ?? data.concept.category}
                        </span>
                        {data.factsBySubject.length > 1 && (
                          <span className="rounded-full bg-amber-100 dark:bg-amber-900/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                            {data.factsBySubject.length} subjects
                          </span>
                        )}
                      </div>
                      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                        {formatBilingualLabel(data.concept.name_en, data.concept.name_bn)}
                      </h1>
                      {data.concept.aliases.length > 0 && (
                        <p className="mt-1.5 text-xs text-slate-500">
                          Also collected as: {data.concept.aliases.join(" · ")}
                        </p>
                      )}
                    </div>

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
                      {summaryText ? "Open Chapter" : "Build Reading Chapter"}
                    </button>

                    {summaryText && (
                      <button
                        onClick={() => generateUnifiedNote(true)}
                        disabled={synthesizing}
                        title="Weave any newly uploaded unique facts into this chapter without rewriting duplicates"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Enrich with New Facts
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

                {/* Friendly Collector Suggestion Banner */}
                {allSuggestions.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-gradient-to-r from-amber-50/90 via-yellow-50/70 to-emerald-50/50 dark:from-amber-950/35 dark:via-slate-900/70 dark:to-emerald-950/25 px-4 py-3.5">
                    <div className="flex items-start gap-2.5 text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-100">
                      <Sparkles className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                      <span>
                        <strong>Hey Naimur</strong> — while revising{" "}
                        <strong>{data.concept.name_bn || data.concept.name_en}</strong>, I have{" "}
                        <strong>{allSuggestions.length} related card(s)</strong> collected from your books
                        {topTeaserNames.length > 0 && (
                          <>
                            {" "}
                            (including <strong>{topTeaserNames.join(", ")}</strong>)
                          </>
                        )}
                        . Check them in the side panel anytime — or stay focused here.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileTab("related")}
                      className="lg:hidden shrink-0 inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 text-white px-3.5 py-2 text-xs font-bold"
                    >
                      View Cards <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Book-Style Reading Material (Clean Footnotes + Clickable Concept Words) */}
                {summaryText ? (
                  <div className="surface-card border-emerald-300/60 dark:border-emerald-800/60 p-6 sm:p-8 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-slate-200/70 dark:border-slate-800">
                      <h2 className="text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <BookOpen className="h-4 w-4" />
                        Reading Chapter
                      </h2>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Click <span className="text-emerald-600 dark:text-emerald-400 underline decoration-dotted">underlined words</span> to peek · tap numbers for sources
                      </span>
                    </div>
                    <div className="flow-root">
                      <TopicFigureCard
                        nameEn={data.concept.name_en}
                        nameBn={data.concept.name_bn}
                      />
                      <MarkdownNote
                        content={summaryText}
                        linkableConcepts={allConceptsList}
                        onConceptClick={openPeekConcept}
                        onCitationClick={handleInlineCitationClick}
                      />
                    </div>
                    <ReferenceImagesGallery
                      facts={data.directFacts}
                      onOpenSource={setPreview}
                    />
                  </div>
                ) : (
                  data.directFacts.length > 0 && (
                    <div className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-dashed border-emerald-300/80 dark:border-emerald-800/80">
                      <div className="space-y-0.5">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Want this as a smooth book-style summary page?
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Combines all notes below into readable paragraphs with bolded key facts and clickable highlighted page citations.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => generateUnifiedNote(false)}
                        disabled={synthesizing}
                        className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2.5 text-xs font-bold shadow-sm active:scale-95 transition-all disabled:opacity-60"
                      >
                        {synthesizing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Generate Reading Chapter
                      </button>
                    </div>
                  )
                )}

                {/* Collected Notes Organized by Subject -> Book */}
                <div className="space-y-4">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <BookOpen className="h-5 w-5 text-emerald-600" />
                    Collected Notes ({data.directFacts.length})
                  </h2>

                  {data.factsBySubject.length === 0 ? (
                    <div className="surface-card p-6 text-sm text-slate-500">
                      No direct notes attached yet. Upload a screenshot mentioning this topic to start collecting!
                    </div>
                  ) : (
                    data.factsBySubject.map((group) => (
                      <section key={group.subject.id} className="surface-card overflow-hidden">
                        <div
                          className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-800 bg-white/50 dark:bg-slate-950/40"
                          style={{ borderLeftWidth: 4, borderLeftColor: group.subject.color }}
                        >
                          <div className="font-bold text-sm text-slate-900 dark:text-white">
                            {group.subject.name_bn ? `${group.subject.name_bn} — ` : ""}
                            {group.subject.name}
                          </div>
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {group.facts.length}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                          {group.books.map((bookCluster) => (
                            <div key={bookCluster.book_title} className="p-4 sm:p-5 space-y-3">
                              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <FileText className="h-3.5 w-3.5 text-emerald-600" />
                                Source: {bookCluster.book_title}
                              </div>

                              <div className="grid grid-cols-1 gap-2.5">
                                {bookCluster.facts.map((fact) => {
                                  const hidden = hideMode && !revealedIds.has(fact.id);
                                  return (
                                    <div
                                      key={fact.id}
                                      className="rounded-2xl border border-slate-200/70 dark:border-slate-800/80 bg-white/75 dark:bg-slate-950/55 p-3.5 sm:p-4 space-y-2.5"
                                    >
                                      {editingFactId === fact.id ? (
                                        <div className="space-y-2">
                                          <textarea
                                            value={editingStatement}
                                            onChange={(e) => setEditingStatement(e.target.value)}
                                            rows={3}
                                            className="w-full rounded-xl border border-emerald-400 bg-white dark:bg-slate-900 p-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                                          />
                                          <div className="flex items-center gap-2">
                                            <button
                                              type="button"
                                              disabled={savingFact}
                                              onClick={() => saveFactEdit(fact.id)}
                                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-3 py-1 text-xs font-semibold disabled:opacity-50"
                                            >
                                              <Check className="h-3.5 w-3.5" /> Save
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingFactId(null);
                                                setEditingStatement("");
                                              }}
                                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs text-slate-600 dark:text-slate-300"
                                            >
                                              <X className="h-3.5 w-3.5" /> Cancel
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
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
                                      )}
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          onClick={() => openFactSource(fact)}
                                          className="citation-chip bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-emerald-950/70 dark:hover:text-emerald-300 border border-slate-200/80 dark:border-slate-700 active:scale-95 transition-all"
                                        >
                                          <FileText className="h-3 w-3" />
                                          {fact.book_title} — p. {fact.page_number}
                                        </button>
                                        {editingFactId !== fact.id && !hidden && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingFactId(fact.id);
                                              setEditingStatement(fact.statement);
                                            }}
                                            title="Fix misread digit or typo"
                                            className="citation-chip bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-600 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-all"
                                          >
                                            <Pencil className="h-2.5 w-2.5" />
                                            Edit
                                          </button>
                                        )}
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
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))
                  )}
                </div>
              </div>

              {/* STICKY RIGHT LINKED SUGGESTION CARDS RAIL */}
              <aside
                className={`lg:col-span-4 lg:sticky lg:top-6 space-y-3.5 ${
                  mobileTab === "focus" ? "hidden lg:block" : "block"
                }`}
              >
                <div className="surface-card p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Link2 className="h-4 w-4 text-amber-500" />
                        Related in Your Library
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Peek anytime without leaving your topic.
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                      {allSuggestions.length}
                    </span>
                  </div>

                  {/* Quick filter pills */}
                  {allSuggestions.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "cross", label: "Cross-Subject" },
                          { id: "person", label: "People" },
                          { id: "other", label: "Era / Place / Text" },
                        ] as Array<{ id: RailFilter; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setRailFilter(tab.id)}
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold border transition-all ${
                            railFilter === tab.id
                              ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                              : "bg-white/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredSuggestions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-500 leading-relaxed">
                      {allSuggestions.length === 0
                        ? "As you upload more books & screenshots (like Pala Dynasty or Haraprasad Shastri), related suggestion cards will appear automatically here!"
                        : "No cards match this filter."}
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[68vh] overflow-y-auto pr-0.5">
                      {filteredSuggestions.map((item) => {
                        const isPeeked = peekedIds.has(item.concept.id);
                        return (
                          <div
                            key={item.concept.id}
                            className={`rounded-2xl border p-3.5 transition-all space-y-2.5 ${
                              item.is_cross_subject
                                ? "border-amber-300/80 dark:border-amber-700/70 bg-amber-50/45 dark:bg-amber-950/20"
                                : "border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-950/60"
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                                  {item.why_related}
                                </span>
                                {item.is_cross_subject && (
                                  <span className="rounded-full bg-amber-200/70 dark:bg-amber-900/70 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 dark:text-amber-200">
                                    Cross
                                  </span>
                                )}
                              </div>
                              <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                                {formatBilingualLabel(item.concept.name_en, item.concept.name_bn)}
                              </div>
                            </div>

                            {item.subjects.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {item.subjects.map((s) => (
                                  <span
                                    key={s.id}
                                    className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2 py-0.5 text-[10px] font-medium"
                                  >
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: s.color }}
                                    />
                                    {s.name}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Action Row: Peek inline OR Dive into topic */}
                            <div className="flex items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => togglePeek(item.concept.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                              >
                                {isPeeked ? (
                                  <>
                                    Hide <ChevronUp className="h-3 w-3" />
                                  </>
                                ) : (
                                  <>
                                    Peek ({item.facts.length}) <ChevronDown className="h-3 w-3" />
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openPeekConcept(
                                    item.concept.id,
                                    formatBilingualLabel(item.concept.name_en, item.concept.name_bn)
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                Quick peek <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>

                            {/* Expanded inline preview so Naimur never loses his place */}
                            {isPeeked && item.facts.length > 0 && (
                              <div className="space-y-2 border-t border-slate-200/70 dark:border-slate-800 pt-2.5">
                                {item.facts.slice(0, 4).map((f) => (
                                  <div
                                    key={f.id}
                                    className="rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 p-2.5 space-y-1.5 text-xs"
                                  >
                                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                                      {f.statement}
                                    </p>
                                    <button
                                      onClick={() => openFactSource(f)}
                                      className="citation-chip bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                                    >
                                      <FileText className="h-2.5 w-2.5" />
                                      {f.book_title} — p. {f.page_number}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </>
        )}
      </div>

      <ConceptPeekDrawer
        stack={peekStack}
        allLinkableConcepts={allConceptsList}
        onNavigateBack={() => setPeekStack((prev) => prev.slice(0, -1))}
        onJumpToIndex={(idx) => setPeekStack((prev) => prev.slice(0, idx + 1))}
        onPushConcept={openPeekConcept}
        onClose={() => setPeekStack([])}
        onOpenSource={setPreview}
      />

      <SourcePreviewDrawer source={preview} onClose={() => setPreview(null)} />
    </AppShell>
  );
}
