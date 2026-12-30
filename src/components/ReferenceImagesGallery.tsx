"use client";

import { useEffect, useState } from "react";
import { Image as ImageIcon, Loader2, Maximize2 } from "lucide-react";
import type { PreviewSource } from "@/components/SourcePreviewDrawer";
import type { FactWithSource } from "@/lib/types";

interface GalleryItem {
  key: string;
  storagePath: string;
  bookTitle: string;
  pageNumber: number;
  subjectName: string;
  subjectColor: string;
  mimeType: string;
  sampleFact: FactWithSource;
}

/**
 * Displays inline thumbnail previews of the actual uploaded book screenshots/pages
 * inside a reading hand-note so the reader can visually connect the prose to the book.
 */
export function ReferenceImagesGallery({
  facts,
  onOpenSource,
}: {
  facts: FactWithSource[];
  onOpenSource: (source: PreviewSource) => void;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loadedSig, setLoadedSig] = useState<string>("");

  const uniqueItems: GalleryItem[] = (() => {
    const map = new Map<string, GalleryItem>();
    for (const f of facts) {
      if (f.mime_type === "application/pdf") continue;
      if (!map.has(f.storage_path)) {
        map.set(f.storage_path, {
          key: f.storage_path,
          storagePath: f.storage_path,
          bookTitle: f.book_title,
          pageNumber: f.page_number,
          subjectName: f.subject_name,
          subjectColor: f.subject_color,
          mimeType: f.mime_type,
          sampleFact: f,
        });
      }
    }
    return Array.from(map.values()).slice(0, 6);
  })();

  const itemKeysSig = uniqueItems.map((i) => i.storagePath).join("|");

  useEffect(() => {
    if (uniqueItems.length === 0) return;
    let cancelled = false;
    const sig = itemKeysSig;

    Promise.all(
      uniqueItems.map(async (item) => {
        try {
          const res = await fetch(
            `/api/source-preview?path=${encodeURIComponent(item.storagePath)}`
          );
          const json = await res.json();
          return [item.storagePath, json.url as string | undefined] as const;
        } catch {
          return [item.storagePath, undefined] as const;
        }
      })
    )
      .then((pairs) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        for (const [k, v] of pairs) {
          if (v) next[k] = v;
        }
        setUrls(next);
      })
      .finally(() => {
        if (!cancelled) setLoadedSig(sig);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKeysSig]);

  if (uniqueItems.length === 0) return null;
  const loading = loadedSig !== itemKeysSig;

  return (
    <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
          Reference Images ({uniqueItems.length})
        </div>
        <span className="text-[10px] text-slate-400">Tap to inspect &amp; highlight</span>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
        {uniqueItems.map((item) => {
          const url = urls[item.storagePath];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() =>
                onOpenSource({
                  bookTitle: item.bookTitle,
                  pageNumber: item.pageNumber,
                  subjectName: item.subjectName,
                  subjectColor: item.subjectColor,
                  storagePath: item.storagePath,
                  mimeType: item.mimeType,
                  excerpt: item.sampleFact.excerpt,
                  statement: item.sampleFact.statement,
                  highlightBbox: item.sampleFact.highlight_bbox ?? null,
                })
              }
              className="group shrink-0 w-40 sm:w-44 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden text-left hover:border-emerald-500 transition-all shadow-xs"
            >
              <div className="relative h-24 w-full bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                {url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={url}
                    alt={`${item.bookTitle} p. ${item.pageNumber}`}
                    className="h-full w-full object-cover object-top group-hover:scale-105 transition-transform"
                  />
                ) : loading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                ) : (
                  <ImageIcon className="h-5 w-5 text-slate-400" />
                )}
                <span className="absolute right-1.5 bottom-1.5 rounded-lg bg-slate-950/75 text-white p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                  {item.bookTitle}
                </div>
                <div className="text-[10px] text-slate-500">Page {item.pageNumber}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
