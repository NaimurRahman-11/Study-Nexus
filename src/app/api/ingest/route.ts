import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { extractPageKnowledge } from "@/lib/gemini";
import { persistPageExtraction } from "@/lib/linker";
import { IngestRequestSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let pageIdForError: string | null = null;
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json();
    const parsed = IngestRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { pageId } = parsed.data;
    pageIdForError = pageId;

    const { data: page, error: pageErr } = await supabase
      .from("source_pages")
      .select(
        "id, page_number, storage_path, mime_type, book_id, book:books!inner(id, title, subject_id, subject:subjects!inner(id, name, color))"
      )
      .eq("id", pageId)
      .eq("user_id", user.id)
      .single();

    if (pageErr || !page) {
      return NextResponse.json({ error: "Source page not found" }, { status: 404 });
    }

    await supabase
      .from("source_pages")
      .update({ status: "processing", error_message: null })
      .eq("id", pageId)
      .eq("user_id", user.id);

    const { data: blob, error: dlErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(page.storage_path);

    if (dlErr || !blob) {
      throw new Error(dlErr?.message || "Failed to download uploaded file from storage.");
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const book = page.book as unknown as {
      id: string;
      title: string;
      subject_id: string;
      subject: { id: string; name: string; color: string };
    };

    const extraction = await extractPageKnowledge(buffer, page.mime_type, {
      subjectName: book.subject.name,
      bookTitle: book.title,
      pageNumber: page.page_number,
    });

    const summary = await persistPageExtraction(supabase, {
      userId: user.id,
      pageId: page.id,
      bookId: book.id,
      subjectId: book.subject_id,
      pageNumber: page.page_number,
      extraction,
    });

    // Resolve names of other connected subjects for friendly UI celebration banner
    let connectedSubjects: Array<{ id: string; name: string; color: string }> = [];
    if (summary.connectedSubjectIds.length > 0) {
      const { data: subjRows } = await supabase
        .from("subjects")
        .select("id, name, color")
        .in("id", summary.connectedSubjectIds);
      connectedSubjects = (subjRows ?? []) as Array<{ id: string; name: string; color: string }>;
    }

    return NextResponse.json({
      status: "done",
      pageId: page.id,
      pageNumber: page.page_number,
      summary: {
        ...summary,
        connectedSubjects,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ingestion failed";
    if (pageIdForError) {
      try {
        const { supabase, user } = await requireUser();
        if (user) {
          await supabase
            .from("source_pages")
            .update({ status: "failed", error_message: message.slice(0, 500) })
            .eq("id", pageIdForError)
            .eq("user_id", user.id);
        }
      } catch {
        // Ignore secondary update error
      }
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
