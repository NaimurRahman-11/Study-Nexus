import { NextRequest, NextResponse } from "next/server";
import { ensureDefaultSubjects } from "@/lib/seed";
import { CreateSubjectSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const subjects = await ensureDefaultSubjects(supabase, user.id);
    return NextResponse.json(
      { subjects },
      {
        headers: {
          "Cache-Control": "private, max-age=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load subjects" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json();
    const parsed = CreateSubjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("subjects")
      .insert({
        user_id: user.id,
        name: parsed.data.name.trim(),
        name_bn: parsed.data.name_bn?.trim() || null,
        color: parsed.data.color,
        sort_order: 99,
      })
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ subject: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create subject" },
      { status: 500 }
    );
  }
}
