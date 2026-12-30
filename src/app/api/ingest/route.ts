import { after, NextRequest, NextResponse } from "next/server";
import { findTopicById, matchTopicIdForFact } from "@/lib/bcs-syllabus";
import { STORAGE_BUCKET } from "@/lib/constants";
import { extractPageKnowledge, synthesizeRevisionNote } from "@/lib/gemini";
import { persistPageExtraction } from "@/lib/linker";
import { IngestRequestSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";
import type { Concept, FactWithSource } from "@/lib/types";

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

    // Run optional syllabus hand-note enrichment AFTER sending the HTTP response
    // so uploads return immediately instead of waiting an extra 10-15s!
    if (summary.factsInserted > 0) {
      const touchedTopics = new Set<string>();
      for (const f of extraction.facts) {
        const tid = matchTopicIdForFact(book.subject.name, f.syllabus_topic, f.syllabus_section);
        if (tid) touchedTopics.add(tid);
      }

      if (touchedTopics.size > 0) {
        after(async () => {
          try {
            for (const topicId of Array.from(touchedTopics).slice(0, 2)) {
              const meta = findTopicById(topicId);
              if (!meta) continue;

              const { data: existingNote } = await supabase
                .from("syllabus_notes")
                .select("hand_note")
                .eq("user_id", user.id)
                .eq("topic_id", topicId)
                .maybeSingle();

              const { data: topicFactsRaw } = await supabase
                .from("facts")
                .select(
                  "id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, syllabus_topic, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type)"
                )
                .eq("user_id", user.id)
                .eq("subject_id", book.subject_id)
                .order("importance", { ascending: false })
                .limit(40);

              const matchingFacts: FactWithSource[] = [];
              for (const raw of topicFactsRaw ?? []) {
                const rf = raw as unknown as {
                  id: string;
                  statement: string;
                  excerpt: string | null;
                  language: "bn" | "en" | "mixed";
                  importance: number;
                  page_number: number;
                  page_id: string;
                  book_id: string;
                  subject_id: string;
                  syllabus_topic?: string | null;
                  books: { title: string } | null;
                  subjects: { id: string; name: string; name_bn: string | null; color: string } | null;
                  source_pages: { storage_path: string; mime_type: string } | null;
                };
                const matched =
                  matchTopicIdForFact(book.subject.name, rf.syllabus_topic, null) === topicId;
                if (matched && rf.books && rf.subjects && rf.source_pages) {
                  matchingFacts.push({
                    id: rf.id,
                    statement: rf.statement,
                    excerpt: rf.excerpt,
                    language: rf.language,
                    importance: rf.importance,
                    page_number: rf.page_number,
                    page_id: rf.page_id,
                    book_id: rf.book_id,
                    book_title: rf.books.title,
                    subject_id: rf.subjects.id,
                    subject_name: rf.subjects.name,
                    subject_name_bn: rf.subjects.name_bn,
                    subject_color: rf.subjects.color,
                    role: "primary",
                    storage_path: rf.source_pages.storage_path,
                    mime_type: rf.source_pages.mime_type,
                  });
                }
              }

              if (matchingFacts.length > 0) {
                const handNote = await synthesizeRevisionNote(
                  {
                    id: topicId,
                    user_id: user.id,
                    canonical_key: topicId,
                    name_en: meta.topic.title_en,
                    name_bn: meta.topic.title_bn ?? null,
                    aliases: [],
                    category: "concept",
                    cached_summary: existingNote?.hand_note ?? null,
                    summary_updated_at: null,
                    last_revised_at: null,
                    confidence: "learning",
                    created_at: new Date().toISOString(),
                  } as Concept,
                  matchingFacts,
                  [],
                  existingNote?.hand_note ?? null
                );

                await supabase.from("syllabus_notes").upsert(
                  {
                    user_id: user.id,
                    topic_id: topicId,
                    subject_id: book.subject_id,
                    hand_note: handNote,
                    fact_count: matchingFacts.length,
                    updated_at: new Date().toISOString(),
                  },
                  { onConflict: "user_id,topic_id" }
                );
              }
            }
          } catch {
            // Non-fatal background enrichment error
          }
        });
      }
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
