import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { requireUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const path = request.nextUrl.searchParams.get("path");
    if (!path || !path.startsWith(`${user.id}/`)) {
      return NextResponse.json({ error: "Invalid storage path" }, { status: 403 });
    }

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(path, 3600);

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to generate preview URL" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { url: data.signedUrl },
      {
        headers: {
          "Cache-Control": "private, max-age=1800, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Preview error" },
      { status: 500 }
    );
  }
}
