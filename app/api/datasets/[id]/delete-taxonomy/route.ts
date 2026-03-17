import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.write");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const { taxonomyId } = body as { taxonomyId: string };

    if (!taxonomyId) {
      return NextResponse.json(
        { error: "taxonomyId is required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: taxonomy } = await admin
      .from("dimension_taxonomies")
      .select("id, data_source_id")
      .eq("id", taxonomyId)
      .single();

    if (!taxonomy) {
      return NextResponse.json(
        { error: "Taxonomy not found" },
        { status: 404 }
      );
    }

    const { data: source } = await admin
      .from("data_sources")
      .select("dataset_id")
      .eq("id", taxonomy.data_source_id)
      .single();

    if (!source || source.dataset_id !== id) {
      return NextResponse.json(
        { error: "Taxonomy does not belong to this dataset" },
        { status: 403 }
      );
    }

    const { data: dataset } = await admin
      .from("datasets")
      .select("id")
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!dataset) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await admin
      .from("taxonomy_violations")
      .delete()
      .eq("taxonomy_id", taxonomyId);

    await admin
      .from("dimension_taxonomies")
      .delete()
      .eq("id", taxonomyId);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to delete taxonomy", details: message },
      { status: 500 }
    );
  }
}
