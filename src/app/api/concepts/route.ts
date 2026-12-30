import { NextRequest, NextResponse } from "next/server";
import { normalizeCanonicalKey } from "@/lib/normalize";
import { requireUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const subjectId = request.nextUrl.searchParams.get("subjectId")?.trim() ?? "";
    const multiOnly = request.nextUrl.searchParams.get("multiOnly") === "true";

    const [{ data: concepts }, { data: subjects }, { data: fcRows }] = await Promise.all([
      supabase
        .from("concepts")
        .select(
          "id, user_id, canonical_key, name_en, name_bn, aliases, category, cached_summary, summary_updated_at, last_revised_at, confidence, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("subjects").select("id, name, name_bn, color").eq("user_id", user.id),
      supabase
        .from("fact_concepts")
        .select("concept_id, facts!inner(subject_id)")
        .eq("facts.user_id", user.id),
    ]);

    const subjectById = new Map((subjects ?? []).map((s) => [s.id, s]));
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

    const qKey = normalizeCanonicalKey(q);

    const enriched = (concepts ?? [])
      .map((c) => {
        const sIds = Array.from(conceptSubjects.get(c.id) ?? []);
        return {
          ...c,
          fact_count: conceptFacts.get(c.id) ?? 0,
          subject_count: sIds.length,
          subjects: sIds.map((id) => subjectById.get(id)).filter(Boolean),
        };
      })
      .filter((c) => {
        if (multiOnly && c.subject_count < 2) return false;
        if (subjectId && !c.subjects.some((s) => s?.id === subjectId)) return false;
        if (!qKey) return true;
        const haystack = [c.name_en, c.name_bn ?? "", ...(c.aliases ?? [])]
          .map(normalizeCanonicalKey)
          .join(" ");
        return haystack.includes(qKey);
      })
      .sort((a, b) => b.subject_count - a.subject_count || b.fact_count - a.fact_count);

    return NextResponse.json({ concepts: enriched, subjects: subjects ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load concepts" },
      { status: 500 }
    );
  }
}
