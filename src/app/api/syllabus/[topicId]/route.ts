import { NextRequest, NextResponse } from "next/server";
import { findTopicById, resolveSyllabusSubjectKey } from "@/lib/bcs-syllabus";
import { synthesizeRevisionNote } from "@/lib/gemini";
import { ensureDefaultSubjects } from "@/lib/seed";
import { requireUser } from "@/lib/supabase/server";
import type { Concept, FactWithSource } from "@/lib/types";

export const maxDuration = 60;

type RawFact = {
  id: string;
  statement: string;
  excerpt: string | null;
  language: "bn" | "en" | "mixed";
  importance: number;
  page_number: number;
  page_id: string;
  book_id: string;
  subject_id: string;
  syllabus_section?: string | null;
  syllabus_topic?: string | null;
  highlight_bbox?: number[] | null;
  books: { title: string } | null;
  subjects: { id: string; name: string; name_bn: string | null; color: string } | null;
  source_pages: { storage_path: string; mime_type: string } | null;
};

function matchesTopic(
  text: string | null | undefined,
  titleEn: string,
  titleBn?: string
): boolean {
  if (!text) return false;
  const h = text.toLowerCase();
  if (h.includes(titleEn.toLowerCase())) return true;
  if (titleBn && h.includes(titleBn.toLowerCase())) return true;
  return false;
}

function mapRawFact(f: RawFact): FactWithSource | null {
  if (!f.books || !f.subjects || !f.source_pages) return null;
  return {
    id: f.id,
    statement: f.statement,
    excerpt: f.excerpt,
    language: f.language,
    importance: f.importance,
    page_number: f.page_number,
    page_id: f.page_id,
    book_id: f.book_id,
    book_title: f.books.title,
    subject_id: f.subjects.id,
    subject_name: f.subjects.name,
    subject_name_bn: f.subjects.name_bn,
    subject_color: f.subjects.color,
    role: "primary",
    storage_path: f.source_pages.storage_path,
    mime_type: f.source_pages.mime_type,
    syllabus_section: f.syllabus_section ?? null,
    syllabus_topic: f.syllabus_topic ?? null,
    highlight_bbox: f.highlight_bbox ?? null,
  };
}

async function loadTopicContext(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  topicId: string
) {
  const meta = findTopicById(topicId);
  if (!meta) return null;

  const subjects = await ensureDefaultSubjects(supabase, userId);
  const subject =
    subjects.find((s) => resolveSyllabusSubjectKey(s.name) === meta.subjectKey) ?? null;

  const extSelect =
    "id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, syllabus_section, syllabus_topic, highlight_bbox, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type)";
  const basicSelect =
    "id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type)";

  let factsQuery = supabase
    .from("facts")
    .select(extSelect)
    .eq("user_id", userId)
    .order("importance", { ascending: false });
  if (subject) factsQuery = factsQuery.eq("subject_id", subject.id);

  let factsRes = await factsQuery;
  if (
    factsRes.error &&
    /syllabus_section|syllabus_topic|highlight_bbox|column/i.test(factsRes.error.message)
  ) {
    let retryQuery = supabase
      .from("facts")
      .select(basicSelect)
      .eq("user_id", userId)
      .order("importance", { ascending: false });
    if (subject) retryQuery = retryQuery.eq("subject_id", subject.id);
    factsRes = (await retryQuery) as typeof factsRes;
  }

  const allSubjFacts = ((factsRes.data ?? []) as unknown as RawFact[])
    .map(mapRawFact)
    .filter((x): x is FactWithSource => x !== null);

  // Also grab facts attached to matching concepts (works for older uploads too!)
  const { data: concepts } = await supabase
    .from("concepts")
    .select("id, name_en, name_bn, aliases, category")
    .eq("user_id", userId);

  const matchingConcepts = (concepts ?? []).filter(
    (c) =>
      matchesTopic(c.name_en, meta.topic.title_en, meta.topic.title_bn) ||
      matchesTopic(c.name_bn, meta.topic.title_en, meta.topic.title_bn) ||
      (c.aliases ?? []).some((a: string) =>
        matchesTopic(a, meta.topic.title_en, meta.topic.title_bn)
      )
  );

  const matchedFactMap = new Map<string, FactWithSource>();
  for (const f of allSubjFacts) {
    if (
      matchesTopic(f.syllabus_topic, meta.topic.title_en, meta.topic.title_bn) ||
      matchesTopic(f.statement, meta.topic.title_en, meta.topic.title_bn)
    ) {
      matchedFactMap.set(f.id, f);
    }
  }

  if (matchingConcepts.length > 0) {
    const mcIds = matchingConcepts.map((c) => c.id);
    const { data: fcRows } = await supabase
      .from("fact_concepts")
      .select("fact_id")
      .in("concept_id", mcIds);
    const fcIdSet = new Set((fcRows ?? []).map((r) => r.fact_id));
    for (const f of allSubjFacts) {
      if (fcIdSet.has(f.id)) matchedFactMap.set(f.id, f);
    }
  }

  const topicFacts = Array.from(matchedFactMap.values()).sort(
    (a, b) => b.importance - a.importance || a.page_number - b.page_number
  );

  // Related concepts appearing in those facts (for clickable side suggestions & Quick Peek!)
  let relatedConcepts: Array<{
    id: string;
    name_en: string;
    name_bn: string | null;
    category: string;
  }> = [];

  if (topicFacts.length > 0) {
    const { data: relFc } = await supabase
      .from("fact_concepts")
      .select("concept_id")
      .in(
        "fact_id",
        topicFacts.map((f) => f.id)
      );
    const relIds = new Set((relFc ?? []).map((r) => r.concept_id));
    relatedConcepts = (concepts ?? [])
      .filter((c) => relIds.has(c.id))
      .map((c) => ({
        id: c.id,
        name_en: c.name_en,
        name_bn: c.name_bn,
        category: c.category,
      }));
  }

  // Load saved persistent hand-note if migration 004 exists
  let savedNote: { hand_note: string; fact_count: number; updated_at: string } | null = null;
  const noteRes = await supabase
    .from("syllabus_notes")
    .select("hand_note, fact_count, updated_at")
    .eq("user_id", userId)
    .eq("topic_id", topicId)
    .maybeSingle();

  if (!noteRes.error && noteRes.data) {
    savedNote = noteRes.data;
  }

  return {
    meta,
    subject,
    facts: topicFacts,
    relatedConcepts,
    savedNote,
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { topicId } = await context.params;
    const ctx = await loadTopicContext(supabase, user.id, topicId);
    if (!ctx) return NextResponse.json({ error: "Syllabus topic not found" }, { status: 404 });

    return NextResponse.json({
      topic: ctx.meta.topic,
      section: ctx.meta.section,
      subject: ctx.subject,
      subjectKey: ctx.meta.subjectKey,
      facts: ctx.facts,
      relatedConcepts: ctx.relatedConcepts,
      handNote: ctx.savedNote?.hand_note ?? null,
      handNoteFactCount: ctx.savedNote?.fact_count ?? 0,
      handNoteUpdatedAt: ctx.savedNote?.updated_at ?? null,
      newFactsAvailable: Math.max(0, ctx.facts.length - (ctx.savedNote?.fact_count ?? 0)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load topic" },
      { status: 500 }
    );
  }
}

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { topicId } = await context.params;
    const ctx = await loadTopicContext(supabase, user.id, topicId);
    if (!ctx) return NextResponse.json({ error: "Syllabus topic not found" }, { status: 404 });
    if (ctx.facts.length === 0) {
      return NextResponse.json(
        { error: "No facts uploaded for this topic yet." },
        { status: 400 }
      );
    }

    const fakeConcept = {
      id: topicId,
      user_id: user.id,
      canonical_key: topicId,
      name_en: ctx.meta.topic.title_en,
      name_bn: ctx.meta.topic.title_bn ?? null,
      aliases: [],
      category: "concept",
      cached_summary: ctx.savedNote?.hand_note ?? null,
      summary_updated_at: null,
      last_revised_at: null,
      confidence: "learning",
      created_at: new Date().toISOString(),
    } as Concept;

    // Always rebuild from authoritative database facts so OCR/audit fixes replace any stale digits
    const handNote = await synthesizeRevisionNote(
      fakeConcept,
      ctx.facts,
      [],
      null
    );

    const updatedAt = new Date().toISOString();
    await supabase.from("syllabus_notes").upsert(
      {
        user_id: user.id,
        topic_id: topicId,
        subject_id: ctx.subject?.id ?? null,
        hand_note: handNote,
        fact_count: ctx.facts.length,
        updated_at: updatedAt,
      },
      { onConflict: "user_id,topic_id" }
    );

    return NextResponse.json({
      handNote,
      handNoteFactCount: ctx.facts.length,
      handNoteUpdatedAt: updatedAt,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update hand-note" },
      { status: 500 }
    );
  }
}
