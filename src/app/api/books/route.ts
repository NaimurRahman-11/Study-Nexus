import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { requireUser } from "@/lib/supabase/server";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [{ data: books }, { data: pages }, { data: factCounts }] = await Promise.all([
      supabase
        .from("books")
        .select("*, subject:subjects(id, name, name_bn, color)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("source_pages")
        .select("id, book_id, page_number, storage_path, mime_type, status, error_message, created_at")
        .eq("user_id", user.id)
        .order("page_number", { ascending: true }),
      supabase
        .from("facts")
        .select("page_id, book_id")
        .eq("user_id", user.id),
    ]);

    const factsByPage = new Map<string, number>();
    const factsByBook = new Map<string, number>();
    for (const f of factCounts ?? []) {
      factsByPage.set(f.page_id, (factsByPage.get(f.page_id) ?? 0) + 1);
      factsByBook.set(f.book_id, (factsByBook.get(f.book_id) ?? 0) + 1);
    }

    const pagesByBook = new Map<string, Array<Record<string, unknown>>>();
    for (const p of pages ?? []) {
      const list = pagesByBook.get(p.book_id) ?? [];
      list.push({ ...p, fact_count: factsByPage.get(p.id) ?? 0 });
      pagesByBook.set(p.book_id, list);
    }

    const enriched = (books ?? []).map((b) => ({
      ...b,
      fact_count: factsByBook.get(b.id) ?? 0,
      pages: pagesByBook.get(b.id) ?? [],
    }));

    return NextResponse.json({ books: enriched });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load books" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const id = request.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing book id" }, { status: 400 });

    const { data: pages } = await supabase
      .from("source_pages")
      .select("storage_path")
      .eq("book_id", id)
      .eq("user_id", user.id);

    const paths = (pages ?? []).map((p) => p.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    }

    const { error } = await supabase.from("books").delete().eq("id", id).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete book" },
      { status: 500 }
    );
  }
}
