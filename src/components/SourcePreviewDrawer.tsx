"use client";

import { useEffect, useState } from "react";
import { BookOpen, ExternalLink, Loader2, X } from "lucide-react";

export interface PreviewSource {
  bookTitle: string;
  pageNumber: number;
  subjectName: string;
  subjectColor: string;
  storagePath: string;
  mimeType: string;
  excerpt?: string | null;
  statement?: string;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[88svh] sm:max-h-full sm:h-full w-full sm:max-w-xl flex-col rounded-t-3xl sm:rounded-none bg-white dark:bg-slate-900 shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile drag handle indicator */}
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
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
            aria-label="Close source preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(source.excerpt || source.statement) && (
          <div className="border-b border-slate-200/80 dark:border-slate-800 bg-amber-50/80 dark:bg-amber-950/30 px-5 py-3 text-sm">
            <div className="text-[10px] uppercase tracking-wider font-bold text-amber-700 dark:text-amber-300 mb-1">
              {source.excerpt ? "Source Excerpt" : "Extracted Fact"}
            </div>
            <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
              {source.excerpt || source.statement}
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
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={activeUrl}
              alt={`${source.bookTitle} page ${source.pageNumber}`}
              className="w-full h-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
