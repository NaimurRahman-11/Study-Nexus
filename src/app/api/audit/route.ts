import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { STORAGE_BUCKET } from "@/lib/constants";
import { auditPageFactsAgainstImage } from "@/lib/gemini";
import { requireUser } from "@/lib/supabase/server";

export const maxDuration = 60;

const AuditSchema = z.object({
  pageId: z.string().uuid(),
});

/**
 * Compares all saved facts on a single uploaded page against the ORIGINAL image
 * to detect misread digits (e.g. ২৪ vs ২৮), typos, or factual mismatches.
 */
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json();
    const parsed = AuditSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { pageId } = parsed.data;

    const [{ data: page }, { data: facts }] = await Promise.all([
      supabase
        .from("source_pages")
        .select("id, page_number, storage_path, mime_type, book:books!inner(title)")
        .eq("id", pageId)
        .eq("user_id", user.id)
        .single(),
      supabase
        .from("facts")
        .select("id, statement, excerpt")
        .eq("page_id", pageId)
        .eq("user_id", user.id),
    ]);

    if (!page) return NextResponse.json({ error: "Page not found" }, { status: 404 });
    if (!facts || facts.length === 0) {
      return NextResponse.json({
        pageId,
        pageNumber: page.page_number,
        checkedCount: 0,
        corrections: [],
      });
    }

    const { data: blob, error: dlErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(page.storage_path);
    if (dlErr || !blob) {
      throw new Error(dlErr?.message || "Could not download source page for verification.");
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const corrections = await auditPageFactsAgainstImage(buffer, page.mime_type, facts);
    const book = page.book as unknown as { title: string };

    return NextResponse.json({
      pageId,
      pageNumber: page.page_number,
      bookTitle: book.title,
      checkedCount: facts.length,
      corrections,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Audit failed" },
      { status: 500 }
    );
  }
}
