import { NextRequest, NextResponse } from "next/server";
import { mergeUniqueAliases, normalizeCanonicalKey } from "@/lib/normalize";
import { ConceptPatchSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";
import type { FactWithSource } from "@/lib/types";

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
        "id, user_id, canonical_key, name_en, name_bn, aliases, category, cached_summary, summary_updated_at, last_revised_at, confidence, created_at"
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (cErr || !concept) {
      return NextResponse.json({ error: "Concept not found" }, { status: 404 });
    }

    const [{ data: directRows }, { data: outLinks }, { data: inLinks }] = await Promise.all([
      supabase
        .from("fact_concepts")
        .select(
          "concept_id, role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))"
        )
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

    const directFacts = ((directRows ?? []) as unknown as RawFcRow[])
      .map(mapFactRow)
      .filter((f): f is FactWithSource => Boolean(f))
      .sort((a, b) => b.importance - a.importance || a.page_number - b.page_number);

    // Group direct facts by subject for single-sitting revision
    const groupedMap = new Map<
      string,
      {
        subject: { id: string; name: string; name_bn: string | null; color: string };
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
        facts: [],
      };
      existing.facts.push(f);
      groupedMap.set(f.subject_id, existing);
    }

    // Gather 1-hop connected concepts
    const neighborEntries: Array<{
      neighborId: string;
      relation_label: string;
      direction: "outgoing" | "incoming";
    }> = [];
    const seenNeighbor = new Set<string>();

    for (const l of outLinks ?? []) {
      if (!seenNeighbor.has(l.target_concept_id)) {
        seenNeighbor.add(l.target_concept_id);
        neighborEntries.push({
          neighborId: l.target_concept_id,
          relation_label: l.relation_label,
          direction: "outgoing",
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
        });
      }
    }

    let connectedConcepts: Array<{
      concept: unknown;
      relation_label: string;
      direction: "outgoing" | "incoming";
      subjects: Array<{ id: string; name: string; color: string }>;
      facts: FactWithSource[];
    }> = [];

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
          .select(
            "concept_id, role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))"
          )
          .in("concept_id", neighborIds)
          .eq("facts.user_id", user.id),
      ]);

      const nConceptMap = new Map((nConcepts ?? []).map((c) => [c.id, c]));
      const factsByNeighbor = new Map<string, FactWithSource[]>();
      const directFactIds = new Set(directFacts.map((f) => f.id));

      for (const row of (nFcRows ?? []) as unknown as RawFcRow[]) {
        const mapped = mapFactRow(row);
        if (!mapped) continue;
        // Prefer showing new facts that weren't already listed in directFacts
        const list = factsByNeighbor.get(row.concept_id) ?? [];
        if (!directFactIds.has(mapped.id) || list.length < 2) {
          list.push(mapped);
        }
        factsByNeighbor.set(row.concept_id, list);
      }

      connectedConcepts = neighborEntries
        .map((entry) => {
          const nc = nConceptMap.get(entry.neighborId);
          if (!nc) return null;
          const nFacts = (factsByNeighbor.get(entry.neighborId) ?? [])
            .sort((a, b) => b.importance - a.importance)
            .slice(0, 6);
          const subjMap = new Map<string, { id: string; name: string; color: string }>();
          for (const f of nFacts) {
            subjMap.set(f.subject_id, {
              id: f.subject_id,
              name: f.subject_name,
              color: f.subject_color,
            });
          }
          return {
            concept: nc,
            relation_label: entry.relation_label,
            direction: entry.direction,
            subjects: Array.from(subjMap.values()),
            facts: nFacts,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }

    return NextResponse.json({
      concept,
      directFacts,
      factsBySubject: Array.from(groupedMap.values()),
      connectedConcepts,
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
