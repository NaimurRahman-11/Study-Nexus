import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SUBJECTS } from "./constants";
import type { Subject } from "./types";

/**
 * Ensures the user has the 10 standard BCS / government-job subjects seeded on first visit.
 */
export async function ensureDefaultSubjects(
  supabase: SupabaseClient,
  userId: string
): Promise<Subject[]> {
  const { data: existing, error } = await supabase
    .from("subjects")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (!error && existing && existing.length > 0) {
    return existing as Subject[];
  }

  const rows = DEFAULT_SUBJECTS.map((s) => ({
    user_id: userId,
    name: s.name,
    name_bn: s.name_bn,
    color: s.color,
    sort_order: s.sort_order,
  }));

  await supabase.from("subjects").upsert(rows, {
    onConflict: "user_id,name",
    ignoreDuplicates: true,
  });

  const { data: seeded } = await supabase
    .from("subjects")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  return (seeded ?? []) as Subject[];
}
