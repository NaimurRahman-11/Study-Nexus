import { NextRequest, NextResponse } from "next/server";
import { ensureDefaultSubjects } from "@/lib/seed";
import { formatBilingualLabel, formatRelationLabel } from "@/lib/normalize";
import { requireUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const subjects = await ensureDefaultSubjects(supabase, user.id);
    const subjectFilterParam = request.nextUrl.searchParams.get("subjectIds");
    const allowedSubjectIds = subjectFilterParam
      ? new Set(subjectFilterParam.split(",").filter(Boolean))
      : null;
    const crossOnly = request.nextUrl.searchParams.get("crossOnly") === "true";

    const [{ data: concepts }, { data: fcRows }, { data: links }] = await Promise.all([
      supabase
        .from("concepts")
        .select("id, name_en, name_bn, category")
        .eq("user_id", user.id),
      supabase
        .from("fact_concepts")
        .select("concept_id, facts!inner(subject_id)")
        .eq("facts.user_id", user.id),
      supabase
        .from("concept_links")
        .select("id, source_concept_id, target_concept_id, relation_label")
        .eq("user_id", user.id)
        .eq("status", "confirmed"),
    ]);

    const subjectColorMap = new Map(subjects.map((s) => [s.id, s.color]));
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

    const degreeMap = new Map<string, number>();
    const rawNodes = (concepts ?? [])
      .map((c) => {
        const sIds = Array.from(conceptSubjects.get(c.id) ?? []);
        const primarySubject = sIds[0];
        return {
          id: c.id,
          label: formatBilingualLabel(c.name_en, c.name_bn),
          name_en: c.name_en,
          name_bn: c.name_bn,
          category: c.category,
          color:
            sIds.length > 1
              ? "#eab308" // Gold highlight for cross-subject bridge concepts!
              : (primarySubject ? subjectColorMap.get(primarySubject) : undefined) ?? "#64748b",
          subject_ids: sIds,
          subject_count: sIds.length,
          fact_count: conceptFacts.get(c.id) ?? 0,
          degree: 0,
        };
      })
      .filter((n) => {
        if (!allowedSubjectIds || allowedSubjectIds.size === 0) return true;
        return n.subject_ids.some((id) => allowedSubjectIds.has(id));
      });

    const nodeIdSet = new Set(rawNodes.map((n) => n.id));
    const nodeSubjectsMap = new Map(rawNodes.map((n) => [n.id, new Set(n.subject_ids)]));

    const filteredLinks = (links ?? [])
      .filter((l) => nodeIdSet.has(l.source_concept_id) && nodeIdSet.has(l.target_concept_id))
      .map((l) => {
        const sA = nodeSubjectsMap.get(l.source_concept_id) ?? new Set<string>();
        const sB = nodeSubjectsMap.get(l.target_concept_id) ?? new Set<string>();
        let isCross = sA.size > 1 || sB.size > 1;
        if (!isCross) {
          for (const a of sA) {
            if (!sB.has(a)) {
              isCross = true;
              break;
            }
          }
        }
        return {
          id: l.id,
          source: l.source_concept_id,
          target: l.target_concept_id,
          label: formatRelationLabel(l.relation_label),
          is_cross_subject: isCross,
        };
      })
      .filter((l) => (!crossOnly ? true : l.is_cross_subject));

    for (const l of filteredLinks) {
      degreeMap.set(l.source, (degreeMap.get(l.source) ?? 0) + 1);
      degreeMap.set(l.target, (degreeMap.get(l.target) ?? 0) + 1);
    }

    const activeNodes = crossOnly
      ? rawNodes.filter((n) => (degreeMap.get(n.id) ?? 0) > 0 || n.subject_count > 1)
      : rawNodes;

    const finalNodes = activeNodes.map((n) => ({ ...n, degree: degreeMap.get(n.id) ?? 0 }));

    return NextResponse.json({
      nodes: finalNodes,
      links: filteredLinks,
      subjects,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load graph" },
      { status: 500 }
    );
  }
}
