"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  UploadCloud,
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
import { filterLinkTerms, formatBilingualLabel, isHighValueLinkEntity } from "@/lib/normalize";
import type { FactWithSource, Subject } from "@/lib/types";

interface TopicPayload {
  topic: { id: string; title_en: string; title_bn?: string };
  section: { id: string; title_en: string; title_bn?: string };
  subject: Subject | null;
  subjectKey: string;
  facts: FactWithSource[];
  relatedConcepts: Array<{
    id: string;
    name_en: string;
    name_bn: string | null;
    category: string;
  }>;
  handNote: string | null;
  handNoteFactCount: number;
  handNoteUpdatedAt: string | null;
  newFactsAvailable: number;
}

function buildFallbackMarkdown(facts: FactWithSource[]): {
  markdown: string;
  lookup: Map<string, FactWithSource>;
} {
  const sourceIndex = new Map<string, number>();
  const legend: string[] = [];
  const lookup = new Map<string, FactWithSource>();

  const register = (f: FactWithSource): number => {
    const key = `${f.book_title}|${f.page_number}`;
    let num = sourceIndex.get(key);
    if (!num) {
      num = legend.length + 1;
      sourceIndex.set(key, num);
      legend.push(`[${num}] ${f.book_title}, p. ${f.page_number}`);
      lookup.set(`${f.book_title.toLowerCase()}|${f.page_number}`, f);
    }
    return num;
  };

  const sentences = facts.map((f) => {
    const clean = f.statement.trim().replace(/[।.]+$/, "");
    const punct = /[\u0980-\u09FF]/.test(clean) ? "।" : ".";
    const body = f.importance >= 4 ? `**${clean}${punct}**` : `${clean}${punct}`;
    return `${body}[^${register(f)}]`;
  });

  const paragraphs: string[] = [];
  for (let i = 0; i < sentences.length; i += 3) {
    paragraphs.push(sentences.slice(i, i + 3).join(" "));
  }
  return {
    markdown:
      paragraphs.join("\n\n") +
      (legend.length > 0 ? `\n\nSOURCES:\n${legend.join("\n")}` : ""),
    lookup,
  };
}

export default function TopicHandNotePage() {
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId;

  const [data, setData] = useState<TopicPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [peekStack, setPeekStack] = useState<PeekEntry[]>([]);
  const [allLinkables, setAllLinkables] = useState<LinkableConcept[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/syllabus/${topicId}`)
      .then((r) => r.json().then((json) => ({ ok: r.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) throw new Error(json.error || "Failed to load topic hand-note.");
        setData(json);

        // Curate ONLY high-value related entities (People, Dynasties, Texts, Places, Events)
        const curated: LinkableConcept[] = (
          (json.relatedConcepts ?? []) as TopicPayload["relatedConcepts"]
        )
          .filter((c) => isHighValueLinkEntity(c.category, c.name_en, c.name_bn, false))
          .slice(0, 12)
          .map((c) => ({
            id: c.id,
            label: formatBilingualLabel(c.name_en, c.name_bn),
            terms: filterLinkTerms([c.name_en, c.name_bn]),
          }))
          .filter((c) => c.terms.length > 0);
        setAllLinkables(curated);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Error loading topic.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [topicId]);

  const fallback = useMemo(() => {
    if (!data || data.handNote || data.facts.length === 0) return null;
    return buildFallbackMarkdown(data.facts);
  }, [data]);

  function openPeek(id: string, label: string) {
    setPeekStack((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx >= 0) return prev.slice(0, idx + 1);
      return [...prev, { id, label }];
    });
  }

  function handleCitationClick(bookTitle: string, pageNum: number) {
    if (!data) return;
    const match =
      data.facts.find(
        (f) =>
          f.book_title.toLowerCase() === bookTitle.toLowerCase() &&
          f.page_number === pageNum
      ) ??
      fallback?.lookup.get(`${bookTitle.toLowerCase()}|${pageNum}`) ??
      data.facts.find((f) => f.page_number === pageNum);
    if (match) {
      setPreview({
        bookTitle: match.book_title,
        pageNumber: match.page_number,
        subjectName: match.subject_name,
        subjectColor: match.subject_color,
        storagePath: match.storage_path,
        mimeType: match.mime_type,
        excerpt: match.excerpt,
        statement: match.statement,
        highlightBbox: match.highlight_bbox ?? null,
      });
    }
  }

  async function handleUpdateHandNote() {
    if (!data) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/syllabus/${topicId}`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not update hand-note.");
      setData({
        ...data,
        handNote: json.handNote,
        handNoteFactCount: json.handNoteFactCount,
        handNoteUpdatedAt: json.handNoteUpdatedAt,
        newFactsAvailable: 0,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setUpdating(false);
    }
  }

  const contentToShow = data?.handNote || fallback?.markdown || null;

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-5">
        <Link
          href="/revise"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> BCS Syllabus Tree
        </Link>

        {loading && (
          <div className="flex h-48 items-center justify-center text-slate-500 gap-2 text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Opening your topic hand-note…
          </div>
        )}

        {error && (
          <div className="surface-card border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* Topic Breadcrumb Header */}
            <div
              className="surface-card p-6 sm:p-7 space-y-3"
              style={{
                borderTopWidth: 4,
                borderTopColor: data.subject?.color ?? "#059669",
              }}
            >
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {data.subject?.name_bn || data.subjectKey} →{" "}
                {data.section.title_bn || data.section.title_en}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {data.topic.title_bn || data.topic.title_en}
                  </h1>
                  {data.topic.title_bn && (
                    <p className="text-sm text-slate-500 mt-0.5">{data.topic.title_en}</p>
                  )}
                </div>

                {data.facts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUpdateHandNote}
                    disabled={updating}
                    className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2.5 text-xs font-bold shadow-sm active:scale-95 transition-all disabled:opacity-60"
                  >
                    {updating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : data.handNote ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {data.handNote
                      ? data.newFactsAvailable > 0
                        ? `Enrich Hand-Note (+${data.newFactsAvailable} new)`
                        : "Polish Hand-Note"
                      : "Save as Persistent Hand-Note"}
                  </button>
                )}
              </div>

              {data.facts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                    {data.facts.length} unique note(s) collected
                  </span>
                  {data.handNoteUpdatedAt && (
                    <span>
                      · Hand-note updated{" "}
                      {new Date(data.handNoteUpdatedAt).toLocaleDateString()}
                    </span>
                  )}
                  <span className="text-slate-400">
                    · <strong className="text-slate-600 dark:text-slate-300">Bold lines</strong> = high-yield exam facts
                  </span>
                </div>
              )}
            </div>

            {/* Empty Topic Hand-Note (never redirects away to /upload!) */}
            {data.facts.length === 0 ? (
              <div className="surface-card border-dashed p-8 sm:p-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                  <FileText className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  Your {data.topic.title_bn || data.topic.title_en} hand-note is empty so far
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                  Whenever you upload a book page or screenshot about this topic, StudyNexus extracts the unique exam facts, attaches the reference image, and gradually enriches this hand-note automatically.
                </p>
                <div className="pt-2">
                  <Link
                    href="/upload"
                    className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    Add material for this topic
                  </Link>
                </div>
              </div>
            ) : (
              /* Clean Book-Style Persistent Hand-Note + Inline Reference Images */
              <div className="surface-card p-6 sm:p-8 space-y-2">
                {contentToShow && (
                  <div className="flow-root">
                    <TopicFigureCard
                      nameEn={data.topic.title_en}
                      nameBn={data.topic.title_bn}
                    />
                    <MarkdownNote
                      content={contentToShow}
                      linkableConcepts={allLinkables}
                      onConceptClick={openPeek}
                      onCitationClick={handleCitationClick}
                    />
                  </div>
                )}

                <ReferenceImagesGallery
                  facts={data.facts}
                  onOpenSource={setPreview}
                />

                {allLinkables.length > 0 && (
                  <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Key Linked Entities (tap to quick-peek)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {allLinkables.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => openPeek(c.id, c.label)}
                          className="rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-colors"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <ConceptPeekDrawer
        stack={peekStack}
        allLinkableConcepts={allLinkables}
        onNavigateBack={() => setPeekStack((prev) => prev.slice(0, -1))}
        onJumpToIndex={(idx) => setPeekStack((prev) => prev.slice(0, idx + 1))}
        onPushConcept={openPeek}
        onClose={() => setPeekStack([])}
        onOpenSource={setPreview}
      />

      <SourcePreviewDrawer source={preview} onClose={() => setPreview(null)} />
    </AppShell>
  );
}
