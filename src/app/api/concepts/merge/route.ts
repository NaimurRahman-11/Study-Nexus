import { NextRequest, NextResponse } from "next/server";
import { mergeUniqueAliases } from "@/lib/normalize";
import { MergeActionSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json();
    const parsed = MergeActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { suggestionId, action } = parsed.data;

    if (action === "reject_all") {
      await supabase
        .from("merge_suggestions")
        .update({ status: "rejected" })
        .eq("user_id", user.id)
        .eq("status", "pending");
      return NextResponse.json({ status: "rejected_all" });
    }

    if (!suggestionId) {
      return NextResponse.json({ error: "Missing suggestionId" }, { status: 400 });
    }

    const { data: sugg } = await supabase
      .from("merge_suggestions")
      .select("*")
      .eq("id", suggestionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!sugg) return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });

    if (action === "reject") {
      await supabase
        .from("merge_suggestions")
        .update({ status: "rejected" })
        .eq("id", suggestionId)
        .eq("user_id", user.id);
      return NextResponse.json({ status: "rejected" });
    }

    // Merge concept_b into concept_a
    const [{ data: conceptA }, { data: conceptB }] = await Promise.all([
      supabase.from("concepts").select("*").eq("id", sugg.concept_a_id).eq("user_id", user.id).single(),
      supabase.from("concepts").select("*").eq("id", sugg.concept_b_id).eq("user_id", user.id).single(),
    ]);

    if (!conceptA || !conceptB) {
      await supabase.from("merge_suggestions").delete().eq("id", suggestionId);
      return NextResponse.json({ error: "One of the concepts no longer exists" }, { status: 404 });
    }

    // 1. Move fact_concepts rows from B -> A without duplicating PK
    const { data: bFacts } = await supabase
      .from("fact_concepts")
      .select("fact_id, role")
      .eq("concept_id", conceptB.id);

    for (const row of bFacts ?? []) {
      await supabase.from("fact_concepts").upsert(
        { fact_id: row.fact_id, concept_id: conceptA.id, role: row.role },
        { onConflict: "fact_id,concept_id", ignoreDuplicates: true }
      );
    }

    // 2. Re-point concept_links referencing B -> A
    const [{ data: outB }, { data: inB }] = await Promise.all([
      supabase.from("concept_links").select("*").eq("user_id", user.id).eq("source_concept_id", conceptB.id),
      supabase.from("concept_links").select("*").eq("user_id", user.id).eq("target_concept_id", conceptB.id),
    ]);

    for (const l of outB ?? []) {
      if (l.target_concept_id === conceptA.id) continue;
      await supabase.from("concept_links").upsert(
        {
          user_id: user.id,
          source_concept_id: conceptA.id,
          target_concept_id: l.target_concept_id,
          relation_label: l.relation_label,
          status: l.status,
          evidence_fact_id: l.evidence_fact_id,
        },
        { onConflict: "user_id,source_concept_id,target_concept_id,relation_label", ignoreDuplicates: true }
      );
    }
    for (const l of inB ?? []) {
      if (l.source_concept_id === conceptA.id) continue;
      await supabase.from("concept_links").upsert(
        {
          user_id: user.id,
          source_concept_id: l.source_concept_id,
          target_concept_id: conceptA.id,
          relation_label: l.relation_label,
          status: l.status,
          evidence_fact_id: l.evidence_fact_id,
        },
        { onConflict: "user_id,source_concept_id,target_concept_id,relation_label", ignoreDuplicates: true }
      );
    }

    // 3. Merge bilingual aliases & clear stale cached summary
    const mergedAliases = mergeUniqueAliases(
      conceptA.aliases ?? [],
      [conceptB.name_en, conceptB.name_bn, ...(conceptB.aliases ?? [])],
      conceptA.name_en
    );

    await supabase
      .from("concepts")
      .update({
        name_bn: conceptA.name_bn || conceptB.name_bn || null,
        aliases: mergedAliases,
        cached_summary: null,
        summary_updated_at: null,
      })
      .eq("id", conceptA.id)
      .eq("user_id", user.id);

    // 4. Mark accepted & delete duplicate concept B (cascades old links/fact_concepts/suggestions)
    await supabase
      .from("merge_suggestions")
      .update({ status: "accepted" })
      .eq("id", suggestionId)
      .eq("user_id", user.id);

    await supabase.from("concepts").delete().eq("id", conceptB.id).eq("user_id", user.id);

    return NextResponse.json({ status: "accepted", keptConceptId: conceptA.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Merge failed" },
      { status: 500 }
    );
  }
}
