import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const links: Array<{
      source_a_id: string;
      source_a_column: string;
      source_b_id: string;
      source_b_column: string;
      join_type: string;
    }> = body.links;
    const excludedColumns: Array<{ source_id: string; column: string }> =
      body.excludedColumns ?? [];

    if (!links?.length) {
      return NextResponse.json({ error: "No links provided" }, { status: 400 });
    }

    const admin = createAdminClient();

    // Clear existing links for this dataset so the DB matches the current UI state
    await admin
      .from("column_links")
      .delete()
      .eq("dataset_id", id)
      .eq("owner_id", user.id);

    const baseRow = (link: (typeof links)[number]) => ({
      dataset_id: id,
      owner_id: user.id,
      source_a_id: link.source_a_id,
      source_b_id: link.source_b_id,
      source_a_col: link.source_a_column,
      source_b_col: link.source_b_column,
      link_type: link.join_type,
      ai_confidence: 1.0,
      ai_reasoning: "User confirmed",
    });

    const insertWithExcluded = links.map((link) => ({
      ...baseRow(link),
      excluded_columns: excludedColumns,
    }));

    let { error: insertError } = await admin
      .from("column_links")
      .insert(insertWithExcluded);

    if (insertError?.message?.includes("excluded_columns")) {
      const insertWithout = links.map(baseRow);
      const retry = await admin.from("column_links").insert(insertWithout);
      insertError = retry.error;
    }

    if (insertError) {
      return NextResponse.json(
        { error: insertError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, count: links.length });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { linkId } = body;

    if (!linkId) {
      return NextResponse.json({ error: "Missing linkId" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { error: delError } = await admin
      .from("column_links")
      .delete()
      .eq("id", linkId)
      .eq("owner_id", user.id);

    if (delError) {
      return NextResponse.json({ error: delError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
