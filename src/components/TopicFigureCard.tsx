"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

interface TopicMedia {
  title: string;
  description: string | null;
  thumbnailUrl: string;
  pageUrl: string | null;
  sourceLang: "en" | "bn";
}

/**
 * Displays a crisp, relevant educational figure from Wikimedia/Wikipedia ($0 free!)
 * right inside a handbook chapter so the reader visually connects with the topic.
 * Silently hides if no image is available for an abstract grammar rule.
 */
export function TopicFigureCard({
  nameEn,
  nameBn,
}: {
  nameEn: string;
  nameBn?: string | null;
}) {
  const [media, setMedia] = useState<TopicMedia | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const key = `${nameEn}|${nameBn ?? ""}`;

  useEffect(() => {
    if (!nameEn && !nameBn) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (nameEn) params.set("q", nameEn);
    if (nameBn) params.set("q_bn", nameBn);

    fetch(`/api/topic-media?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { media: null }))
      .then((json) => {
        if (!cancelled) setMedia(json.media ?? null);
      })
      .catch(() => {
        if (!cancelled) setMedia(null);
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(key);
      });

    return () => {
      cancelled = true;
    };
  }, [key, nameEn, nameBn]);

  if (loadedKey !== key || !media) return null;

  return (
    <figure className="float-none sm:float-right sm:ml-5 mb-4 w-full sm:w-52 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70 overflow-hidden shadow-sm">
      <div className="bg-white dark:bg-slate-900 flex items-center justify-center max-h-56 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={media.thumbnailUrl}
          alt={media.title}
          className="w-full h-44 object-cover object-top"
        />
      </div>
      <figcaption className="px-3 py-2 space-y-0.5 text-[11px]">
        <div className="font-bold text-slate-800 dark:text-slate-100 leading-snug">
          {media.title}
        </div>
        {media.description && (
          <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2">
            {media.description}
          </div>
        )}
        {media.pageUrl && (
          <a
            href={media.pageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline pt-0.5"
          >
            Wikipedia <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </figcaption>
    </figure>
  );
}
