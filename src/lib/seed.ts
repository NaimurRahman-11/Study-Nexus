import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SUBJECTS } from "./constants";
import type { Subject } from "./types";

/**
 * Ensures the user has all 10 official BPSC BCS Preliminary syllabus subjects seeded.
 * Surfaces real Supabase errors instead of silently returning an empty array.
 */
export async function ensureDefaultSubjects(
  supabase: SupabaseClient,
  userId: string
): Promise<Subject[]> {
  const { data: existing, error: selectErr } = await supabase
    .from("subjects")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (selectErr) {
    throw new Error(
      `Failed to read subjects table: ${selectErr.message}. Make sure you ran supabase/migrations/001_initial_schema.sql in Supabase SQL Editor.`
    );
  }

  if (existing && existing.length > 0) {
    return existing as Subject[];
  }

  const rows = DEFAULT_SUBJECTS.map((s) => ({
    user_id: userId,
    name: s.name,
    name_bn: s.name_bn,
    color: s.color,
    sort_order: s.sort_order,
  }));

  const { error: upsertErr } = await supabase
    .from("subjects")
    .upsert(rows, { onConflict: "user_id,name", ignoreDuplicates: true });

  if (upsertErr) {
    throw new Error(`Failed to seed default BCS subjects: ${upsertErr.message}`);
  }

  const { data: seeded, error: reloadErr } = await supabase
    .from("subjects")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (reloadErr) {
    throw new Error(`Failed to load seeded subjects: ${reloadErr.message}`);
  }

  return (seeded ?? []) as Subject[];
}
