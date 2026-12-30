import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { UploadUrlRequestSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json();
    const parsed = UploadUrlRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { subjectId, bookTitle, bookAuthor, pageNumber, mimeType, fileExtension } = parsed.data;
    const cleanTitle = bookTitle.trim();

    // Find or create book
    let { data: book } = await supabase
      .from("books")
      .select("id, title, subject_id")
      .eq("user_id", user.id)
      .eq("title", cleanTitle)
      .maybeSingle();

    if (!book) {
      const { data: created, error: createErr } = await supabase
        .from("books")
        .insert({
          user_id: user.id,
          subject_id: subjectId,
          title: cleanTitle,
          author: bookAuthor?.trim() || null,
        })
        .select("id, title, subject_id")
        .single();

      if (createErr || !created) {
        return NextResponse.json(
          { error: createErr?.message || "Failed to create book" },
          { status: 400 }
        );
      }
      book = created;
    }

    const storagePath = `${user.id}/${book.id}/page-${pageNumber}-${Date.now()}.${fileExtension.toLowerCase()}`;

    const { data: signed, error: signErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUploadUrl(storagePath, { upsert: true });

    if (signErr || !signed) {
      return NextResponse.json(
        {
          error:
            signErr?.message ||
            `Could not create signed upload URL. Make sure the private bucket "${STORAGE_BUCKET}" exists.`,
        },
        { status: 500 }
      );
    }

    // Upsert source_pages row so re-uploading the same printed page number updates cleanly
    const { data: page, error: pageErr } = await supabase
      .from("source_pages")
      .upsert(
        {
          user_id: user.id,
          book_id: book.id,
          page_number: pageNumber,
          storage_path: storagePath,
          mime_type: mimeType,
          status: "pending",
          error_message: null,
        },
        { onConflict: "book_id,page_number" }
      )
      .select("id, page_number, storage_path, book_id")
      .single();

    if (pageErr || !page) {
      return NextResponse.json(
        { error: pageErr?.message || "Failed to register source page" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      book,
      page,
      uploadUrl: signed.signedUrl,
      token: signed.token,
      storagePath,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to prepare upload" },
      { status: 500 }
    );
  }
}
