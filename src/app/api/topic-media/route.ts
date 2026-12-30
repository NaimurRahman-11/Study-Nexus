import { NextRequest, NextResponse } from "next/server";

interface WikiSummaryResponse {
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  content_urls?: { desktop?: { page?: string } };
}

async function fetchWikiSummary(lang: "en" | "bn", query: string) {
  const clean = query.trim();
  if (!clean || clean.length < 2) return null;

  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    clean.replace(/\s+/g, "_")
  )}`;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "StudyNexus/1.0 (personal educational study app)",
      },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as WikiSummaryResponse;
    const thumb = data.thumbnail?.source || data.originalimage?.source;
    if (!thumb) return null;
    return {
      title: data.title ?? clean,
      description: data.description ?? null,
      thumbnailUrl: thumb,
      pageUrl: data.content_urls?.desktop?.page ?? null,
      sourceLang: lang,
    };
  } catch {
    return null;
  }
}

/**
 * Free ($0, zero API key) educational figure lookup via Wikipedia REST Summary API.
 * Tries English Wikipedia first, then Bengali Wikipedia.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const qBn = request.nextUrl.searchParams.get("q_bn")?.trim() ?? "";

  if (!q && !qBn) {
    return NextResponse.json({ media: null });
  }

  const media =
    (q ? await fetchWikiSummary("en", q) : null) ??
    (qBn ? await fetchWikiSummary("bn", qBn) : null) ??
    (q ? await fetchWikiSummary("bn", q) : null);

  return NextResponse.json(
    { media },
    {
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    }
  );
}
