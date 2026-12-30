"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, ExternalLink, Highlighter, Loader2, X } from "lucide-react";

export interface PreviewSource {
  bookTitle: string;
  pageNumber: number;
  subjectName: string;
  subjectColor: string;
  storagePath: string;
  mimeType: string;
  excerpt?: string | null;
  statement?: string;
  highlightBbox?: number[] | null; // [ymin, xmin, ymax, xmax] normalized 0-1000
}

export function SourcePreviewDrawer({
  source,
  onClose,
}: {
  source: PreviewSource | null;
  onClose: () => void;
}) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHighlight, setShowHighlight] = useState(true);
  const highlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!source) return;
    const path = source.storagePath;
    let cancelled = false;

    fetch(`/api/source-preview?path=${encodeURIComponent(path)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.url) {
          setSignedUrl(data.url);
          setError(null);
        } else {
          setSignedUrl(null);
          setError(data.error || "Could not load source preview.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSignedUrl(null);
          setError("Network error while loading source preview.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedPath(path);
      });

    return () => {
      cancelled = true;
    };
  }, [source]);

  if (!source) return null;

  const loading = loadedPath !== source.storagePath;
  const activeUrl = loading ? null : signedUrl;
  const activeError = loading ? null : error;
  const isPdf = source.mimeType === "application/pdf";

  const bbox =
    Array.isArray(source.highlightBbox) && source.highlightBbox.length === 4
      ? source.highlightBbox
      : null;

  const highlightStyle = bbox
    ? {
        top: `${Math.max(0, Math.min(98, bbox[0] / 10))}%`,
        left: `${Math.max(0, Math.min(98, bbox[1] / 10))}%`,
        height: `${Math.max(2, Math.min(100, (bbox[2] - bbox[0]) / 10))}%`,
        width: `${Math.max(3, Math.min(100, (bbox[3] - bbox[1]) / 10))}%`,
      }
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[90svh] sm:max-h-full sm:h-full w-full sm:max-w-xl flex-col rounded-t-3xl sm:rounded-none bg-white dark:bg-slate-900 shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: source.subjectColor }}
              />
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {source.subjectName}
              </span>
            </div>
            <h3 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white truncate">
              <BookOpen className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">{source.bookTitle}</span>
              <span className="shrink-0 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 px-2.5 py-0.5 text-[11px] font-semibold">
                p. {source.pageNumber}
              </span>
            </h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {bbox && !isPdf && (
              <button
                type="button"
                onClick={() => setShowHighlight((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold border transition-all ${
                  showHighlight
                    ? "bg-yellow-200/90 border-yellow-400 text-yellow-950"
                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                }`}
                title="Toggle yellow highlight on image"
              >
                <Highlighter className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{showHighlight ? "Highlighted" : "Show"}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
              aria-label="Close source preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Highlighted verbatim reference snippet */}
        {(source.excerpt || source.statement) && (
          <div className="border-b border-yellow-300/60 dark:border-yellow-700/50 bg-yellow-50/95 dark:bg-yellow-950/30 px-5 py-3 text-sm">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold text-yellow-800 dark:text-yellow-300 mb-1.5">
              <Highlighter className="h-3 w-3" />
              {source.excerpt ? "Highlighted Reference Sentence" : "Extracted Fact"}
            </div>
            <p className="text-slate-900 dark:text-slate-100 leading-relaxed">
              <mark className="rounded px-1 py-0.5 bg-yellow-300/75 dark:bg-yellow-400/35 text-slate-950 dark:text-yellow-50">
                {source.excerpt || source.statement}
              </mark>
            </p>
          </div>
        )}

        <div className="flex-1 overflow-auto p-4 bg-slate-100/80 dark:bg-slate-950 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {loading && (
            <div className="flex h-56 items-center justify-center text-slate-500 gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Loading original page…
            </div>
          )}
          {activeError && (
            <div className="rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-4 text-sm text-red-700 dark:text-red-300">
              {activeError}
            </div>
          )}
          {activeUrl && isPdf && (
            <div className="flex flex-col gap-3 h-full">
              <iframe
                src={activeUrl}
                title={`${source.bookTitle} page ${source.pageNumber}`}
                className="w-full min-h-[420px] sm:min-h-[520px] flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"
              />
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 py-2.5 text-xs font-semibold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open PDF in new tab
              </a>
            </div>
          )}
          {activeUrl && !isPdf && (
            <div className="relative inline-block w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeUrl}
                alt={`${source.bookTitle} page ${source.pageNumber}`}
                onLoad={() => {
                  if (highlightRef.current) {
                    highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
                  }
                }}
                className="block w-full h-auto"
              />
              {showHighlight && highlightStyle && (
                <div
                  ref={highlightRef}
                  style={highlightStyle}
                  aria-label="Highlighted reference region"
                  className="pointer-events-none absolute rounded-md bg-yellow-300/40 ring-2 ring-yellow-400 shadow-[0_0_24px_rgba(250,204,21,0.55)] mix-blend-multiply dark:mix-blend-normal dark:bg-yellow-300/30 transition-all"
                />
              )}
            </div>
          )}
          {activeUrl && !isPdf && !bbox && (
            <p className="mt-2.5 text-center text-[11px] text-slate-500">
              Tip: Re-upload or retry older images to automatically locate the yellow highlight box on the image itself.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
