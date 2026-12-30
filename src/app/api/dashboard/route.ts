import { NextResponse } from "next/server";
import { ensureDefaultSubjects } from "@/lib/seed";
import { requireUser } from "@/lib/supabase/server";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const subjects = await ensureDefaultSubjects(supabase, user.id);

    const [
      { count: bookCount },
      { count: pageDoneCount },
      { count: factCount },
      { data: concepts },
      { data: fcRows },
      { data: links },
      { data: suggestions },
      { data: recentPages },
    ] = await Promise.all([
      supabase.from("books").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase
        .from("source_pages")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("status", "done"),
      supabase.from("facts").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase
        .from("concepts")
        .select("id, canonical_key, name_en, name_bn, aliases, category, confidence, last_revised_at, cached_summary")
        .eq("user_id", user.id),
      supabase
        .from("fact_concepts")
        .select("concept_id, facts!inner(subject_id)")
        .eq("facts.user_id", user.id),
      supabase
        .from("concept_links")
        .select("source_concept_id, target_concept_id")
        .eq("user_id", user.id)
        .eq("status", "confirmed"),
      supabase
        .from("merge_suggestions")
        .select("id, similarity, status, concept_a_id, concept_b_id")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("similarity", { ascending: false })
        .limit(10),
      supabase
        .from("source_pages")
        .select("id, page_number, status, error_message, created_at, book:books!inner(id, title, subject:subjects!inner(id, name, color))")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const conceptById = new Map((concepts ?? []).map((c) => [c.id, c]));

    const conceptSubjects = new Map<string, Set<string>>();
    const conceptFacts = new Map<string, number>();

    for (const row of fcRows ?? []) {
      const factsVal = row.facts as unknown as { subject_id: string } | Array<{ subject_id: string }>;
      const sid = Array.isArray(factsVal) ? factsVal[0]?.subject_id : factsVal?.subject_id;
      conceptFacts.set(row.concept_id, (conceptFacts.get(row.concept_id) ?? 0) + 1);
      if (sid) {
        const set = conceptSubjects.get(row.concept_id) ?? new Set<string>();
        set.add(sid);
        conceptSubjects.set(row.concept_id, set);
      }
    }

    const enrichedConcepts = (concepts ?? []).map((c) => {
      const sIds = Array.from(conceptSubjects.get(c.id) ?? []);
      return {
        ...c,
        fact_count: conceptFacts.get(c.id) ?? 0,
        subject_count: sIds.length,
        subjects: sIds
          .map((id) => subjectById.get(id))
          .filter(Boolean)
          .map((s) => ({ id: s!.id, name: s!.name, name_bn: s!.name_bn, color: s!.color })),
      };
    });

    const topConnected = enrichedConcepts
      .slice()
      .sort((a, b) => b.subject_count - a.subject_count || b.fact_count - a.fact_count)
      .slice(0, 8);

    const crossSubjectCount = (links ?? []).filter((l) => {
      const sA = conceptSubjects.get(l.source_concept_id);
      const sB = conceptSubjects.get(l.target_concept_id);
      if (!sA || !sB) return false;
      for (const a of sA) {
        if (!sB.has(a)) return true;
      }
      return false;
    }).length;

    const hydratedSuggestions = (suggestions ?? [])
      .map((s) => ({
        id: s.id,
        similarity: s.similarity,
        status: s.status,
        concept_a: conceptById.get(s.concept_a_id),
        concept_b: conceptById.get(s.concept_b_id),
      }))
      .filter((s) => s.concept_a && s.concept_b);

    return NextResponse.json(
      {
        stats: {
          books: bookCount ?? 0,
          pages: pageDoneCount ?? 0,
          facts: factCount ?? 0,
          concepts: (concepts ?? []).length,
          crossSubjectLinks: crossSubjectCount,
          multiSubjectConcepts: enrichedConcepts.filter((c) => c.subject_count > 1).length,
        },
        subjects,
        topConnected,
        mergeSuggestions: hydratedSuggestions,
        recentPages: recentPages ?? [],
      },
      {
        headers: {
          "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard" },
      { status: 500 }
    );
  }
}
