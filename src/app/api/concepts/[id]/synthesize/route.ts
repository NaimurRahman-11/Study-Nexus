import { NextRequest, NextResponse } from "next/server";
import { synthesizeRevisionNote } from "@/lib/gemini";
import { formatRelationLabel } from "@/lib/normalize";
import { requireUser } from "@/lib/supabase/server";
import type { Concept, FactWithSource } from "@/lib/types";

export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    const force = request.nextUrl.searchParams.get("force") === "true";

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

    if (!force && concept.cached_summary) {
      return NextResponse.json({
        summary: concept.cached_summary,
        updatedAt: concept.summary_updated_at,
        cached: true,
      });
    }

    // Load direct facts
    const { data: directRows } = await supabase
      .from("fact_concepts")
      .select(
        "role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))"
      )
      .eq("concept_id", id)
      .eq("facts.user_id", user.id);

    const mapRow = (row: unknown): FactWithSource | null => {
      const r = row as {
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
      if (!r?.facts?.books || !r.facts.subjects || !r.facts.source_pages) return null;
      return {
        id: r.facts.id,
        statement: r.facts.statement,
        excerpt: r.facts.excerpt,
        language: r.facts.language,
        importance: r.facts.importance,
        page_number: r.facts.page_number,
        page_id: r.facts.page_id,
        book_id: r.facts.book_id,
        book_title: r.facts.books.title,
        subject_id: r.facts.subjects.id,
        subject_name: r.facts.subjects.name,
        subject_name_bn: r.facts.subjects.name_bn,
        subject_color: r.facts.subjects.color,
        role: r.role,
        storage_path: r.facts.source_pages.storage_path,
        mime_type: r.facts.source_pages.mime_type,
      };
    };

    const directFacts = (directRows ?? []).map(mapRow).filter((x): x is FactWithSource => Boolean(x));

    // Load 1-hop links
    const [{ data: outLinks }, { data: inLinks }] = await Promise.all([
      supabase
        .from("concept_links")
        .select("target_concept_id, relation_label")
        .eq("user_id", user.id)
        .eq("source_concept_id", id)
        .eq("status", "confirmed"),
      supabase
        .from("concept_links")
        .select("source_concept_id, relation_label")
        .eq("user_id", user.id)
        .eq("target_concept_id", id)
        .eq("status", "confirmed"),
    ]);

    const neighborIds = Array.from(
      new Set([
        ...(outLinks ?? []).map((l) => l.target_concept_id),
        ...(inLinks ?? []).map((l) => l.source_concept_id),
      ])
    ).slice(0, 12);

    const connectedSummary: Array<{ name: string; relation: string; topFacts: FactWithSource[] }> = [];

    if (neighborIds.length > 0) {
      const [{ data: nConcepts }, { data: nFcRows }] = await Promise.all([
        supabase.from("concepts").select("id, name_en, name_bn").in("id", neighborIds),
        supabase
          .from("fact_concepts")
          .select(
            "concept_id, role, facts!inner(id, statement, excerpt, language, importance, page_number, page_id, book_id, subject_id, books(title), subjects(id, name, name_bn, color), source_pages(storage_path, mime_type))"
          )
          .in("concept_id", neighborIds)
          .eq("facts.user_id", user.id),
      ]);

      const directIds = new Set(directFacts.map((f) => f.id));
      const relById = new Map<string, string>();
      for (const l of outLinks ?? []) relById.set(l.target_concept_id, formatRelationLabel(l.relation_label));
      for (const l of inLinks ?? []) {
        if (!relById.has(l.source_concept_id)) {
          relById.set(l.source_concept_id, formatRelationLabel(l.relation_label));
        }
      }

      for (const nc of nConcepts ?? []) {
        const rows = (nFcRows ?? []).filter((r) => r.concept_id === nc.id);
        const topFacts = rows
          .map(mapRow)
          .filter((x): x is FactWithSource => x !== null && !directIds.has(x.id))
          .slice(0, 4);
        if (topFacts.length > 0) {
          connectedSummary.push({
            name: nc.name_bn ? `${nc.name_bn} (${nc.name_en})` : nc.name_en,
            relation: relById.get(nc.id) ?? "related to",
            topFacts,
          });
        }
      }
    }

    // Always rebuild fresh from the authoritative database facts so corrected digits/edits
    // immediately replace any stale text from an older cached summary.
    const summary = await synthesizeRevisionNote(
      concept as Concept,
      directFacts,
      connectedSummary,
      null
    );
    const updatedAt = new Date().toISOString();

    await supabase
      .from("concepts")
      .update({ cached_summary: summary, summary_updated_at: updatedAt })
      .eq("id", id)
      .eq("user_id", user.id);

    return NextResponse.json({ summary, updatedAt, cached: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to synthesize revision note" },
      { status: 500 }
    );
  }
}
