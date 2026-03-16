import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateApiKey(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!auth.scopes.includes("datasets:read")) {
    return NextResponse.json(
      { error: "Insufficient scope: datasets:read required" },
      { status: 403 }
    );
  }

  const { id } = await params;
  const admin = createAdminClient();

  const { data: dataset, error } = await admin
    .from("datasets")
    .select("id, name, created_at")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .single();

  if (error || !dataset) {
    return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
  }

  const { data: sources } = await admin
    .from("data_sources")
    .select("id, file_name, file_type, table_name, schema_meta, row_count, last_updated_at")
    .eq("dataset_id", id)
    .eq("workspace_id", auth.workspaceId);

  return NextResponse.json({
    dataset: {
      ...dataset,
      sources: sources ?? [],
    },
  });
}
