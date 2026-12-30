"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { MarkdownNote, type LinkableConcept } from "@/components/MarkdownNote";
import type { PreviewSource } from "@/components/SourcePreviewDrawer";
import { TopicFigureCard } from "@/components/TopicFigureCard";
import { CATEGORY_LABELS } from "@/lib/constants";
import { filterLinkTerms, formatBilingualLabel, isHighValueLinkEntity } from "@/lib/normalize";
import type { FactWithSource, RevisionPayload } from "@/lib/types";

export interface PeekEntry {
  id: string;
  label: string;
}

/**
 * Turns raw atomic facts into a single calm, book-like reading paragraph with:
 * - High-yield competitive-exam facts (importance >= 4) automatically bolded
 * - Deduplicated superscript footnotes (¹ ² ³) instead of repeated source pills
 * - One clean collapsible Sources footer at the bottom
 */
function buildReadableFallbackMarkdown(facts: FactWithSource[]): {
  markdown: string;
  sourceLookup: Map<string, FactWithSource>;
} {
  const sourceIndex = new Map<string, number>();
  const legend: string[] = [];
  const sourceLookup = new Map<string, FactWithSource>();

  const register = (f: FactWithSource): number => {
    const key = `${f.book_title}|${f.page_number}`;
    let num = sourceIndex.get(key);
    if (!num) {
      num = legend.length + 1;
      sourceIndex.set(key, num);
      legend.push(`[${num}] ${f.book_title}, p. ${f.page_number}`);
      sourceLookup.set(`${f.book_title.toLowerCase()}|${f.page_number}`, f);
    }
    return num;
  };

  // Deduplicate exact/near-identical statements client-side just in case
  const seen = new Set<string>();
  const uniqueFacts: FactWithSource[] = [];
  for (const f of facts) {
    const norm = f.statement.trim().replace(/\s+/g, " ").toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      uniqueFacts.push(f);
    }
  }

  // Group into clean readable prose paragraphs (~3 sentences per paragraph)
  const sentences = uniqueFacts.map((f) => {
    const clean = f.statement.trim().replace(/[।.]+$/, "");
    const punct = /[\u0980-\u09FF]/.test(clean) ? "।" : ".";
    const fn = `[^${register(f)}]`;
    const body = f.importance >= 4 ? `**${clean}${punct}**` : `${clean}${punct}`;
    return `${body}${fn}`;
  });

  const paragraphs: string[] = [];
  for (let i = 0; i < sentences.length; i += 3) {
    paragraphs.push(sentences.slice(i, i + 3).join(" "));
  }

  const markdown =
    paragraphs.join("\n\n") +
    (legend.length > 0 ? `\n\nSOURCES:\n${legend.join("\n")}` : "");

  return { markdown, sourceLookup };
}

/**
 * Single Breadcrumb-Stacked Quick-View Drawer:
 * - Zero cluttered pills — reads like a crisp mini textbook page with superscript footnotes
 * - High-yield exam lines automatically bolded for fast scanning
 * - Clicking another linked word pushes onto the Breadcrumb Trail (no nested popup chaos)
 */
export function ConceptPeekDrawer({
  stack,
  onNavigateBack,
  onJumpToIndex,
  onPushConcept,
  onClose,
  onOpenSource,
  allLinkableConcepts,
}: {
  stack: PeekEntry[];
  onNavigateBack: () => void;
  onJumpToIndex: (index: number) => void;
  onPushConcept: (conceptId: string, label: string) => void;
  onClose: () => void;
  onOpenSource: (source: PreviewSource) => void;
  allLinkableConcepts: LinkableConcept[];
}) {
  const active = stack[stack.length - 1] ?? null;
  const [payload, setPayload] = useState<RevisionPayload | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [showRefs, setShowRefs] = useState(false);

  useEffect(() => {
    if (!active) return;
    const targetId = active.id;
    let cancelled = false;

    fetch(`/api/concepts/${targetId}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) {
          setPayload(null);
          setError(json.error || "Could not load topic.");
        } else {
          setPayload(json);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPayload(null);
          setError("Network error while loading quick view.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedId(targetId);
      });

    return () => {
      cancelled = true;
    };
  }, [active]);

  const activePayload = active && loadedId === active.id ? payload : null;

  const fallbackReadable = useMemo(() => {
    if (!activePayload || activePayload.concept.cached_summary || activePayload.directFacts.length === 0) {
      return null;
    }
    return buildReadableFallbackMarkdown(activePayload.directFacts);
  }, [activePayload]);

  if (!active) return null;

  const loading = loadedId !== active.id;
  const activeError = loading ? null : error;

  const innerLinkables: LinkableConcept[] = activePayload
    ? activePayload.connectedConcepts
        .filter(
          (c) =>
            c.concept.id !== active.id &&
            isHighValueLinkEntity(
              c.concept.category,
              c.concept.name_en,
              c.concept.name_bn,
              c.is_cross_subject
            )
        )
        .slice(0, 10)
        .map((c) => ({
          id: c.concept.id,
          label: formatBilingualLabel(c.concept.name_en, c.concept.name_bn),
          terms: filterLinkTerms([
            c.concept.name_en,
            c.concept.name_bn,
            ...(c.concept.aliases ?? []),
          ]),
        }))
        .filter((c) => c.terms.length > 0)
    : allLinkableConcepts;

  const handleOpenFact = (fact: FactWithSource) => {
    onOpenSource({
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
  };

  async function handleFormatAsChapter() {
    if (!activePayload) return;
    setBuilding(true);
    try {
      const res = await fetch(`/api/concepts/${activePayload.concept.id}/synthesize`, {
        method: "POST",
      });
      const json = await res.json();
      if (res.ok && json.summary) {
        setPayload({
          ...activePayload,
          concept: { ...activePayload.concept, cached_summary: json.summary },
        });
      }
    } finally {
      setBuilding(false);
    }
  }

  const contentToRender =
    activePayload?.concept.cached_summary || fallbackReadable?.markdown || null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[85svh] sm:max-h-full sm:h-full w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-none bg-white dark:bg-slate-900 shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Breadcrumb Header */}
        <div className="border-b border-slate-200/80 dark:border-slate-800 px-5 py-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {stack.length > 1 && (
                <button
                  type="button"
                  onClick={onNavigateBack}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0"
                >
                  <ArrowLeft className="h-3 w-3" /> Back
                </button>
              )}
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Quick Peek
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Link
                href={`/revise/${active.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500"
              >
                Full Page <ExternalLink className="h-3 w-3" />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick peek"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {stack.length > 1 && (
            <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px]">
              {stack.map((entry, idx) => {
                const isLast = idx === stack.length - 1;
                return (
                  <div key={`${entry.id}-${idx}`} className="flex items-center gap-1 shrink-0">
                    {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
                    {isLast ? (
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.label}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onJumpToIndex(idx)}
                        className="text-slate-500 hover:text-emerald-600 hover:underline"
                      >
                        {entry.label}
                      </button>
                    )}
                  </div>
                );
              })}
            </nav>
          )}
        </div>

        {/* Clean Readable Quick-Peek Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {loading && (
            <div className="flex h-40 items-center justify-center text-slate-500 gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Opening {active.label}…
            </div>
          )}

          {activeError && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-700 dark:text-red-300">
              {activeError}
            </div>
          )}

          {activePayload && (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {CATEGORY_LABELS[activePayload.concept.category] ??
                      activePayload.concept.category}
                    {activePayload.factsBySubject.length > 1 &&
                      ` · ${activePayload.factsBySubject.length} subjects`}
                  </span>
                  {!activePayload.concept.cached_summary &&
                    activePayload.directFacts.length > 0 && (
                      <button
                        type="button"
                        onClick={handleFormatAsChapter}
                        disabled={building}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        {building ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Polish Chapter
                      </button>
                    )}
                </div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                  {formatBilingualLabel(
                    activePayload.concept.name_en,
                    activePayload.concept.name_bn
                  )}
                </h2>
                <p className="text-[11px] text-slate-400">
                  <strong className="text-slate-600 dark:text-slate-300">Bold lines</strong> = high-yield exam facts · tap numbers for sources
                </p>
              </div>

              {contentToRender ? (
                <div className="flow-root">
                  <TopicFigureCard
                    nameEn={activePayload.concept.name_en}
                    nameBn={activePayload.concept.name_bn}
                  />
                  <MarkdownNote
                    content={contentToRender}
                    linkableConcepts={innerLinkables}
                    onConceptClick={(cid, lbl) => onPushConcept(cid, lbl)}
                    onCitationClick={(bookTitle, pageNum) => {
                      const match =
                        activePayload.directFacts.find(
                          (f) =>
                            f.book_title.toLowerCase() === bookTitle.toLowerCase() &&
                            f.page_number === pageNum
                        ) ??
                        fallbackReadable?.sourceLookup.get(
                          `${bookTitle.toLowerCase()}|${pageNum}`
                        );
                      if (match) handleOpenFact(match);
                    }}
                  />
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  No direct notes stored for this topic yet.
                </p>
              )}

              {/* Optional toggle for raw source references inside Quick Peek */}
              {activePayload.directFacts.length > 0 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRefs((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-emerald-600 transition-colors"
                  >
                    <FileText className="h-3 w-3" />
                    <span>{showRefs ? "Hide" : "Inspect"} raw highlighted excerpts</span>
                    {showRefs ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                  {showRefs && (
                    <div className="mt-2.5 space-y-2">
                      {activePayload.directFacts.map((fact) => (
                        <button
                          key={fact.id}
                          type="button"
                          onClick={() => handleOpenFact(fact)}
                          className="w-full text-left rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-emerald-500 p-2.5 text-xs space-y-1 transition-colors"
                        >
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {fact.book_title}, p. {fact.page_number}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {fact.excerpt || fact.statement}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Keep Exploring — only high-value related entities (People, Dynasties, Texts, Places) */}
              {innerLinkables.length > 0 && (
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Related Key Entities (opens here with Back)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {innerLinkables.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onPushConcept(c.id, c.label)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-colors"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
