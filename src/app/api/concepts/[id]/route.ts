import { NextRequest, NextResponse } from "next/server";
import { formatRelationLabel, mergeUniqueAliases, normalizeCanonicalKey } from "@/lib/normalize";
import { ConceptPatchSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";
import type { ConnectedConceptItem, FactWithSource } from "@/lib/types";

type RawFcRow = {
  concept_id: string;
  role: "primary" | "mentioned";
  facts: {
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
};

function mapFactRow(row: RawFcRow): FactWithSource | null {
  const f = row.facts;
  if (!f || !f.subjects || !f.books || !f.source_pages) return null;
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
    role: row.role,
    storage_path: f.source_pages.storage_path,
    mime_type: f.source_pages.mime_type,
    syllabus_section: f.syllabus_section ?? null,
    syllabus_topic: f.syllabus_topic ?? null,
    highlight_bbox: f.highlight_bbox ?? null,
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;

    const { data: concept, error: cErr } = await supabase
      .from("concepts")
      .select(
        "id, user_id, canonical_key, name_en, name_bn, aliases, category, cached_summary, summary_updated_at, last_revised_at, confidence, embedding, created_at"
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (cErr || !concept) {
      return NextResponse.json({ error: "Concept not found" }, { status: 404 });
    }

    const conceptEmbedding = concept.embedding as string | null;
    const { embedding: _unusedEmbedding, ...publicConcept } = concept;
    void _unusedEmbedding;

    const factSelectExtended =
      "concept_id, role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, syllabus_section, syllabus_topic, highlight_bbox, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))";
    const factSelectBasic =
      "concept_id, role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))";

    const [directRes, { data: outLinks }, { data: inLinks }] =
      await Promise.all([
        supabase
          .from("fact_concepts")
          .select(factSelectExtended)
          .eq("concept_id", id)
          .eq("facts.user_id", user.id),
        supabase
          .from("concept_links")
          .select("id, target_concept_id, relation_label")
          .eq("user_id", user.id)
          .eq("source_concept_id", id)
          .eq("status", "confirmed"),
        supabase
          .from("concept_links")
          .select("id, source_concept_id, relation_label")
          .eq("user_id", user.id)
          .eq("target_concept_id", id)
          .eq("status", "confirmed"),
      ]);

    let directRows = directRes.data;
    const directErr = directRes.error;
    const useBasicFacts = Boolean(
      directErr && /syllabus_section|syllabus_topic|highlight_bbox|column/i.test(directErr.message)
    );
    if (useBasicFacts) {
      const retry = await supabase
        .from("fact_concepts")
        .select(factSelectBasic)
        .eq("concept_id", id)
        .eq("facts.user_id", user.id);
      directRows = retry.data as typeof directRows;
    }

    const directFacts = ((directRows ?? []) as unknown as RawFcRow[])
      .map(mapFactRow)
      .filter((f): f is FactWithSource => Boolean(f))
      .sort((a, b) => b.importance - a.importance || a.page_number - b.page_number);

    const directSubjectIds = new Set(directFacts.map((f) => f.subject_id));
    const directBookTitles = new Set(directFacts.map((f) => f.book_title));
    const directFactIds = directFacts.map((f) => f.id);

    // Group direct facts by Subject -> Book so it feels organized instead of a flat list
    const groupedMap = new Map<
      string,
      {
        subject: { id: string; name: string; name_bn: string | null; color: string };
        booksMap: Map<string, FactWithSource[]>;
        facts: FactWithSource[];
      }
    >();
    for (const f of directFacts) {
      const existing = groupedMap.get(f.subject_id) ?? {
        subject: {
          id: f.subject_id,
          name: f.subject_name,
          name_bn: f.subject_name_bn,
          color: f.subject_color,
        },
        booksMap: new Map<string, FactWithSource[]>(),
        facts: [],
      };
      existing.facts.push(f);
      const bookFacts = existing.booksMap.get(f.book_title) ?? [];
      bookFacts.push(f);
      existing.booksMap.set(f.book_title, bookFacts);
      groupedMap.set(f.subject_id, existing);
    }

    const factsBySubject = Array.from(groupedMap.values()).map((g) => ({
      subject: g.subject,
      books: Array.from(g.booksMap.entries()).map(([book_title, facts]) => ({
        book_title,
        facts,
      })),
      facts: g.facts,
    }));

    // Collect connected concept candidates from:
    // (a) explicit concept_links
    // (b) co-occurrence inside the same fact (helps existing uploads too!)
    // (c) semantic vector similarity via pgvector match_concepts
    const neighborEntries: Array<{
      neighborId: string;
      relation_label: string;
      direction: "outgoing" | "incoming";
      source_type: "direct_link" | "semantic_match";
      similarity?: number;
    }> = [];
    const seenNeighbor = new Set<string>([id]);

    for (const l of outLinks ?? []) {
      if (!seenNeighbor.has(l.target_concept_id)) {
        seenNeighbor.add(l.target_concept_id);
        neighborEntries.push({
          neighborId: l.target_concept_id,
          relation_label: l.relation_label,
          direction: "outgoing",
          source_type: "direct_link",
        });
      }
    }
    for (const l of inLinks ?? []) {
      if (!seenNeighbor.has(l.source_concept_id)) {
        seenNeighbor.add(l.source_concept_id);
        neighborEntries.push({
          neighborId: l.source_concept_id,
          relation_label: l.relation_label,
          direction: "incoming",
          source_type: "direct_link",
        });
      }
    }

    // (b) Co-mentioned concepts on the same facts
    if (directFactIds.length > 0) {
      const { data: coRows } = await supabase
        .from("fact_concepts")
        .select("concept_id")
        .in("fact_id", directFactIds)
        .neq("concept_id", id);

      for (const r of coRows ?? []) {
        if (!seenNeighbor.has(r.concept_id)) {
          seenNeighbor.add(r.concept_id);
          neighborEntries.push({
            neighborId: r.concept_id,
            relation_label: "mentioned_with",
            direction: "outgoing",
            source_type: "direct_link",
          });
        }
      }
    }

    // (c) Semantic related concepts via pgvector (catches later uploads even without explicit edge)
    if (conceptEmbedding) {
      const { data: simConcepts } = await supabase.rpc("match_concepts", {
        p_user_id: user.id,
        p_embedding: conceptEmbedding,
        p_threshold: 0.62,
        p_limit: 8,
      });
      for (const sc of simConcepts ?? []) {
        if (!seenNeighbor.has(sc.id)) {
          seenNeighbor.add(sc.id);
          neighborEntries.push({
            neighborId: sc.id,
            relation_label: "semantically_related",
            direction: "outgoing",
            source_type: "semantic_match",
            similarity: Number(sc.similarity),
          });
        }
      }
    }

    let connectedConcepts: ConnectedConceptItem[] = [];

    if (neighborEntries.length > 0) {
      const neighborIds = neighborEntries.map((n) => n.neighborId);
      const [{ data: nConcepts }, { data: nFcRows }] = await Promise.all([
        supabase
          .from("concepts")
          .select(
            "id, user_id, canonical_key, name_en, name_bn, aliases, category, cached_summary, summary_updated_at, last_revised_at, confidence, created_at"
          )
          .in("id", neighborIds)
          .eq("user_id", user.id),
        supabase
          .from("fact_concepts")
          .select(useBasicFacts ? factSelectBasic : factSelectExtended)
          .in("concept_id", neighborIds)
          .eq("facts.user_id", user.id),
      ]);

      const nConceptMap = new Map((nConcepts ?? []).map((c) => [c.id, c]));
      const factsByNeighbor = new Map<string, FactWithSource[]>();
      const directFactIdSet = new Set(directFactIds);

      for (const row of (nFcRows ?? []) as unknown as RawFcRow[]) {
        const mapped = mapFactRow(row);
        if (!mapped) continue;
        const list = factsByNeighbor.get(row.concept_id) ?? [];
        list.push(mapped);
        factsByNeighbor.set(row.concept_id, list);
      }

      connectedConcepts = neighborEntries
        .map((entry): ConnectedConceptItem | null => {
          const nc = nConceptMap.get(entry.neighborId);
          if (!nc) return null;

          const allNeighborFacts = factsByNeighbor.get(entry.neighborId) ?? [];
          // Prefer showing NEW facts from other books/subjects first so peeking gives fresh info!
          const freshFacts = allNeighborFacts.filter((f) => !directFactIdSet.has(f.id));
          const orderedFacts = (freshFacts.length > 0 ? freshFacts : allNeighborFacts)
            .sort((a, b) => b.importance - a.importance || a.page_number - b.page_number)
            .slice(0, 6);

          const subjMap = new Map<
            string,
            { id: string; name: string; name_bn?: string | null; color: string }
          >();
          const bookSet = new Map<string, { title: string; page_number: number }>();
          let isCrossSubject = false;

          for (const f of allNeighborFacts) {
            subjMap.set(f.subject_id, {
              id: f.subject_id,
              name: f.subject_name,
              name_bn: f.subject_name_bn,
              color: f.subject_color,
            });
            bookSet.set(`${f.book_title}:${f.page_number}`, {
              title: f.book_title,
              page_number: f.page_number,
            });
            if (directSubjectIds.size > 0 && !directSubjectIds.has(f.subject_id)) {
              isCrossSubject = true;
            }
          }

          const whyRelated =
            entry.source_type === "semantic_match"
              ? `Similar topic (${Math.round((entry.similarity ?? 0) * 100)}% match) found in your library`
              : isCrossSubject
              ? `Cross-subject connection · ${formatRelationLabel(entry.relation_label)}`
              : entry.relation_label === "mentioned_with"
              ? "Mentioned together in your notes"
              : `Linked via "${formatRelationLabel(entry.relation_label)}"`;

          return {
            concept: nc,
            relation_label: entry.relation_label,
            direction: entry.direction,
            source_type: entry.source_type,
            is_cross_subject: isCrossSubject,
            why_related: whyRelated,
            books: Array.from(bookSet.values()).slice(0, 3),
            subjects: Array.from(subjMap.values()),
            facts: orderedFacts,
          };
        })
        .filter((x): x is ConnectedConceptItem => x !== null)
        // Float cross-subject & direct-link enriched cards to the top!
        .sort((a, b) => {
          if (a.is_cross_subject !== b.is_cross_subject) return a.is_cross_subject ? -1 : 1;
          if (a.source_type !== b.source_type) return a.source_type === "direct_link" ? -1 : 1;
          return b.facts.length - a.facts.length;
        });
    }

    const totalSubjectsSet = new Set(directSubjectIds);
    const totalBooksSet = new Set(directBookTitles);
    for (const cc of connectedConcepts) {
      for (const s of cc.subjects) totalSubjectsSet.add(s.id);
      for (const b of cc.books) totalBooksSet.add(b.title);
    }

    return NextResponse.json({
      concept: publicConcept,
      directFacts,
      factsBySubject,
      connectedConcepts,
      clusterStats: {
        totalSubjects: totalSubjectsSet.size,
        totalBooks: totalBooksSet.size,
        crossSubjectSuggestions: connectedConcepts.filter((c) => c.is_cross_subject).length,
        totalConnectedTopics: connectedConcepts.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load revision data" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    const body = await request.json();
    const parsed = ConceptPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const update: Record<string, unknown> = {};
    if (parsed.data.confidence) update.confidence = parsed.data.confidence;
    if (parsed.data.markRevised) update.last_revised_at = new Date().toISOString();
    if (parsed.data.name_en) {
      update.name_en = parsed.data.name_en.trim();
      update.canonical_key = normalizeCanonicalKey(parsed.data.name_en);
    }
    if (parsed.data.name_bn !== undefined) {
      update.name_bn = parsed.data.name_bn?.trim() || null;
    }
    if (parsed.data.aliases) {
      update.aliases = mergeUniqueAliases([], parsed.data.aliases, parsed.data.name_en);
    }

    const { data, error } = await supabase
      .from("concepts")
      .update(update)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(
        "id, user_id, canonical_key, name_en, name_bn, aliases, category, cached_summary, summary_updated_at, last_revised_at, confidence, created_at"
      )
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ concept: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update concept" },
      { status: 500 }
    );
  }
}
