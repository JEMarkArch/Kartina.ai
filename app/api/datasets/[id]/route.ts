import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.write");
  } catch (err) {
    return handleClientError(err);
  }

  const { id: datasetId } = await params;
  const admin = createAdminClient();

  const { data: dataset } = await admin
    .from("datasets")
    .select("id")
    .eq("id", datasetId)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
  }

  const { data: sources } = await admin
    .from("data_sources")
    .select("id, table_name, storage_path")
    .eq("dataset_id", datasetId);

  const sourceIds = (sources ?? []).map((s) => s.id);

  if (sourceIds.length > 0) {
    const orFilter = sourceIds
      .flatMap((id) => [`source_a_id.eq.${id}`, `source_b_id.eq.${id}`])
      .join(",");
    await admin.from("column_links").delete().or(orFilter);
  }

  for (const src of sources ?? []) {
    if (src.table_name) {
      try {
        await executeAdminSql(`DROP TABLE IF EXISTS "${src.table_name}"`);
      } catch {
        // table may already be gone
      }
    }
    if (src.storage_path) {
      await admin.storage.from("datasets").remove([src.storage_path]);
    }
  }

  if (sourceIds.length > 0) {
    await admin.from("data_sources").delete().eq("dataset_id", datasetId);
  }

  await admin.from("datasets").delete().eq("id", datasetId);

  return NextResponse.json({ success: true, deleted: datasetId });
}
