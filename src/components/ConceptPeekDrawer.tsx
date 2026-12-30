"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { MarkdownNote, type LinkableConcept } from "@/components/MarkdownNote";
import type { PreviewSource } from "@/components/SourcePreviewDrawer";
import { CATEGORY_LABELS } from "@/lib/constants";
import { formatBilingualLabel } from "@/lib/normalize";
import type { FactWithSource, RevisionPayload } from "@/lib/types";

export interface PeekEntry {
  id: string;
  label: string;
}

/**
 * Single Breadcrumb-Stacked Quick-View Drawer:
 * Solves nested topic links cleanly — instead of spawning modal-on-modal popups,
 * clicking another linked word inside the drawer pushes it onto the breadcrumb trail!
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

  if (!active) return null;

  const loading = loadedId !== active.id;
  const activePayload = loading ? null : payload;
  const activeError = loading ? null : error;

  const innerLinkables: LinkableConcept[] = activePayload
    ? [
        ...allLinkableConcepts,
        ...activePayload.connectedConcepts.map((c) => ({
          id: c.concept.id,
          label: formatBilingualLabel(c.concept.name_en, c.concept.name_bn),
          terms: [
            c.concept.name_en,
            ...(c.concept.name_bn ? [c.concept.name_bn] : []),
            ...(c.concept.aliases ?? []),
          ],
        })),
      ].filter((c) => c.id !== active.id)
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

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[85svh] sm:max-h-full sm:h-full w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-none bg-white dark:bg-slate-900 shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile handle */}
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

          {/* Clickable Breadcrumb Trail (solves nested popups cleanly!) */}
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

        {/* Scrollable Quick View Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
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
              <div>
                <div className="text-[11px] font-semibold text-slate-500 mb-1">
                  {CATEGORY_LABELS[activePayload.concept.category] ?? activePayload.concept.category}
                  {activePayload.factsBySubject.length > 1 &&
                    ` · ${activePayload.factsBySubject.length} subjects`}
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">
                  {formatBilingualLabel(
                    activePayload.concept.name_en,
                    activePayload.concept.name_bn
                  )}
                </h2>
              </div>

              {activePayload.concept.cached_summary ? (
                <MarkdownNote
                  content={activePayload.concept.cached_summary}
                  linkableConcepts={innerLinkables}
                  onConceptClick={(cid, lbl) => onPushConcept(cid, lbl)}
                  onCitationClick={(bookTitle, pageNum) => {
                    const match = activePayload.directFacts.find(
                      (f) =>
                        f.book_title.toLowerCase() === bookTitle.toLowerCase() &&
                        f.page_number === pageNum
                    );
                    if (match) handleOpenFact(match);
                  }}
                />
              ) : (
                <div className="space-y-3">
                  {activePayload.directFacts.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No direct notes stored for this topic yet.
                    </p>
                  ) : (
                    activePayload.directFacts.map((fact) => (
                      <div
                        key={fact.id}
                        className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2"
                      >
                        <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                          {fact.statement}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleOpenFact(fact)}
                          className="citation-chip bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-emerald-600"
                        >
                          <FileText className="h-3 w-3" />
                          {fact.book_title}, p. {fact.page_number}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Related topics inside the Peek Drawer push onto the SAME breadcrumb stack */}
              {activePayload.connectedConcepts.length > 0 && (
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Keep Exploring (opens here with Back)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activePayload.connectedConcepts.map((c) => {
                      const label = formatBilingualLabel(c.concept.name_en, c.concept.name_bn);
                      return (
                        <button
                          key={c.concept.id}
                          type="button"
                          onClick={() => onPushConcept(c.concept.id, label)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-colors"
                        >
                          {c.concept.name_bn || c.concept.name_en}
                        </button>
                      );
                    })}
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
