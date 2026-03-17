import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.read");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const admin = createAdminClient();

  const { data: dataset } = await admin
    .from("datasets")
    .select("id, overlap_mode")
    .eq("id", id)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: sources } = await admin
    .from("data_sources")
    .select("id, file_name, overlap_override, ingestion_status")
    .eq("dataset_id", id)
    .order("created_at", { ascending: true });

  return NextResponse.json({
    overlapMode: dataset.overlap_mode ?? "latest_file",
    sources: (sources ?? []).map((s) => ({
      id: s.id,
      fileName: s.file_name,
      overlapOverride: s.overlap_override,
      ingestionStatus: s.ingestion_status ?? "ok",
    })),
  });
}

export async function PATCH(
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
  const body = await request.json();
  const { overlapMode, sourceId, overlapOverride } = body as {
    overlapMode?: string;
    sourceId?: string;
    overlapOverride?: string | null;
  };

  const admin = createAdminClient();

  const { data: dataset } = await admin
    .from("datasets")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (overlapMode !== undefined) {
    if (!["keep_all", "latest_file"].includes(overlapMode)) {
      return NextResponse.json({ error: "Invalid overlap mode" }, { status: 400 });
    }
    const { error } = await admin
      .from("datasets")
      .update({ overlap_mode: overlapMode })
      .eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  if (sourceId !== undefined) {
    if (overlapOverride !== null && overlapOverride !== undefined &&
        !["keep_all", "latest_file"].includes(overlapOverride)) {
      return NextResponse.json({ error: "Invalid overlap override" }, { status: 400 });
    }
    const { error } = await admin
      .from("data_sources")
      .update({ overlap_override: overlapOverride ?? null })
      .eq("id", sourceId)
      .eq("dataset_id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  return NextResponse.json({ success: true });
}
