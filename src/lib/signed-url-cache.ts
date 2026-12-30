"use client";

const urlCache = new Map<string, { url: string; expiresAt: number }>();
const inflight = new Map<string, Promise<string | null>>();

/**
 * Fetches and caches Supabase signed preview URLs in memory for 25 minutes
 * (server issues 1-hour URLs), eliminating redundant round-trips when reopening
 * thumbnails or switching between reading notes & source previews.
 */
export function getCachedSignedUrl(storagePath: string): Promise<string | null> {
  const cached = urlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.url);
  }

  const pending = inflight.get(storagePath);
  if (pending) return pending;

  const promise = fetch(`/api/source-preview?path=${encodeURIComponent(storagePath)}`)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = await res.json();
      const url = typeof json.url === "string" ? json.url : null;
      if (url) {
        urlCache.set(storagePath, { url, expiresAt: Date.now() + 25 * 60 * 1000 });
      }
      return url;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(storagePath);
    });

  inflight.set(storagePath, promise);
  return promise;
}
