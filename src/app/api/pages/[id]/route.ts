import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { requireUser } from "@/lib/supabase/server";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    const { data: page } = await supabase
      .from("source_pages")
      .select("storage_path")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!page) return NextResponse.json({ error: "Page not found" }, { status: 404 });

    if (page.storage_path) {
      await supabase.storage.from(STORAGE_BUCKET).remove([page.storage_path]);
    }

    const { error } = await supabase
      .from("source_pages")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete page" },
      { status: 500 }
    );
  }
}
