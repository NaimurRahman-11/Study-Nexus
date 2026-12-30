import { NextResponse } from "next/server";
import { getSyllabusForSubject } from "@/lib/bcs-syllabus";
import { ensureDefaultSubjects } from "@/lib/seed";
import { requireUser } from "@/lib/supabase/server";

function matchToken(haystack: string | null | undefined, en: string, bn?: string): boolean {
  if (!haystack) return false;
  const h = haystack.toLowerCase();
  if (en && h.includes(en.toLowerCase())) return true;
  if (bn && h.includes(bn.toLowerCase())) return true;
  return false;
}

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const subjects = await ensureDefaultSubjects(supabase, user.id);

    // Fetch concepts + fact counts mapped to subjects & optional syllabus_topic
    const [{ data: concepts }, { data: fcRows }, initialFactsRes] = await Promise.all([
      supabase
        .from("concepts")
        .select("id, name_en, name_bn, aliases, category, confidence")
        .eq("user_id", user.id),
      supabase
        .from("fact_concepts")
        .select("concept_id, facts!inner(id, subject_id)")
        .eq("facts.user_id", user.id),
      supabase
        .from("facts")
        .select("id, subject_id, syllabus_section, syllabus_topic")
        .eq("user_id", user.id),
    ]);

    let factsWithTopic: Array<{
      id: string;
      subject_id: string;
      syllabus_section?: string | null;
      syllabus_topic?: string | null;
    }> = (initialFactsRes.data ?? []) as Array<{
      id: string;
      subject_id: string;
      syllabus_section?: string | null;
      syllabus_topic?: string | null;
    }>;

    // Graceful fallback if migration 003 hasn't been executed in Supabase yet
    if (
      initialFactsRes.error &&
      /syllabus_section|syllabus_topic|column/i.test(initialFactsRes.error.message)
    ) {
      const retry = await supabase
        .from("facts")
        .select("id, subject_id")
        .eq("user_id", user.id);
      factsWithTopic = (retry.data ?? []).map((f) => ({ ...f, syllabus_section: null, syllabus_topic: null }));
    }

    const conceptSubjects = new Map<string, Set<string>>();
    const conceptFactCount = new Map<string, number>();

    for (const row of fcRows ?? []) {
      const f = row.facts as unknown as { id: string; subject_id: string } | Array<{ id: string; subject_id: string }>;
      const sid = Array.isArray(f) ? f[0]?.subject_id : f?.subject_id;
      conceptFactCount.set(row.concept_id, (conceptFactCount.get(row.concept_id) ?? 0) + 1);
      if (sid) {
        const set = conceptSubjects.get(row.concept_id) ?? new Set<string>();
        set.add(sid);
        conceptSubjects.set(row.concept_id, set);
      }
    }

    const topicRows = (factsWithTopic ?? []) as Array<{
      id: string;
      subject_id: string;
      syllabus_section?: string | null;
      syllabus_topic?: string | null;
    }>;

    const tree = subjects.map((subj) => {
      const sections = getSyllabusForSubject(subj.name);
      const subjFacts = topicRows.filter((f) => f.subject_id === subj.id);
      const subjConcepts = (concepts ?? []).filter((c) =>
        (conceptSubjects.get(c.id) ?? new Set()).has(subj.id)
      );

      const enrichedSections = sections.map((sec) => {
        const enrichedTopics = sec.topics.map((topic) => {
          const matchedFactCount = subjFacts.filter(
            (f) =>
              matchToken(f.syllabus_topic, topic.title_en, topic.title_bn) ||
              matchToken(f.syllabus_section, topic.title_en, topic.title_bn)
          ).length;

          const matchedConcepts = subjConcepts
            .filter(
              (c) =>
                matchToken(c.name_en, topic.title_en, topic.title_bn) ||
                matchToken(c.name_bn, topic.title_en, topic.title_bn) ||
                (c.aliases ?? []).some((a: string) =>
                  matchToken(a, topic.title_en, topic.title_bn)
                )
            )
            .map((c) => ({
              id: c.id,
              name_en: c.name_en,
              name_bn: c.name_bn,
              fact_count: conceptFactCount.get(c.id) ?? 0,
            }));

          return {
            ...topic,
            fact_count: matchedFactCount,
            concepts: matchedConcepts,
          };
        });

        const sectionFactCount = enrichedTopics.reduce((sum, t) => sum + t.fact_count, 0);
        return {
          ...sec,
          fact_count: sectionFactCount,
          topics: enrichedTopics,
        };
      });

      return {
        subject: subj,
        total_facts: subjFacts.length,
        concept_count: subjConcepts.length,
        concepts: subjConcepts.map((c) => ({
          id: c.id,
          name_en: c.name_en,
          name_bn: c.name_bn,
          category: c.category,
          fact_count: conceptFactCount.get(c.id) ?? 0,
          subject_count: (conceptSubjects.get(c.id) ?? new Set()).size,
        })),
        sections: enrichedSections,
      };
    });

    return NextResponse.json(
      { tree },
      {
        headers: {
          "Cache-Control": "private, max-age=20, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load syllabus tree" },
      { status: 500 }
    );
  }
}
