import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminSql } from "@/lib/sql/admin-query";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: datasetId } = await params;
  const admin = createAdminClient();

  // Verify dataset belongs to user
  const { data: dataset } = await admin
    .from("datasets")
    .select("id")
    .eq("id", datasetId)
    .eq("owner_id", user.id)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
  }

  // Fetch all sources in this dataset
  const { data: sources } = await admin
    .from("data_sources")
    .select("id, table_name, storage_path")
    .eq("dataset_id", datasetId);

  const sourceIds = (sources ?? []).map((s) => s.id);

  // Delete all column_links referencing any source in this dataset
  if (sourceIds.length > 0) {
    const orFilter = sourceIds
      .flatMap((id) => [`source_a_id.eq.${id}`, `source_b_id.eq.${id}`])
      .join(",");
    await admin.from("column_links").delete().or(orFilter);
  }

  // Drop dynamic tables and remove storage files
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

  // Delete all data_sources
  if (sourceIds.length > 0) {
    await admin.from("data_sources").delete().eq("dataset_id", datasetId);
  }

  // Delete the dataset itself
  await admin.from("datasets").delete().eq("id", datasetId);

  return NextResponse.json({ success: true, deleted: datasetId });
}
