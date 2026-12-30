import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

const FactPatchSchema = z.object({
  statement: z.string().min(1).max(1200).optional(),
  excerpt: z.string().max(1200).nullable().optional(),
  importance: z.number().int().min(1).max(5).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    const body = await request.json();
    const parsed = FactPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const update: Record<string, unknown> = {};
    if (parsed.data.statement !== undefined) update.statement = parsed.data.statement.trim();
    if (parsed.data.excerpt !== undefined) update.excerpt = parsed.data.excerpt?.trim() || null;
    if (parsed.data.importance !== undefined) update.importance = parsed.data.importance;

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "No fields to update." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("facts")
      .update(update)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id, subject_id, statement, excerpt, importance")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    // Invalidate stale cached chapters referencing this fact so corrected digits/wording appear immediately
    const { data: fcRows } = await supabase
      .from("fact_concepts")
      .select("concept_id")
      .eq("fact_id", id);

    const linkedConceptIds = (fcRows ?? []).map((r) => r.concept_id);
    if (linkedConceptIds.length > 0) {
      await supabase
        .from("concepts")
        .update({ cached_summary: null, summary_updated_at: null })
        .in("id", linkedConceptIds)
        .eq("user_id", user.id);
    }

    if (data?.subject_id) {
      // Gracefully clear cached syllabus hand-notes for this subject (if migration 004 is applied)
      await supabase
        .from("syllabus_notes")
        .delete()
        .eq("user_id", user.id)
        .eq("subject_id", data.subject_id);
    }

    return NextResponse.json({ fact: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update fact" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    const { error } = await supabase
      .from("facts")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete fact" },
      { status: 500 }
    );
  }
}
