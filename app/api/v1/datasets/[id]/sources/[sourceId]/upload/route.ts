import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; sourceId: string }> }
) {
  const auth = await authenticateApiKey(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!auth.scopes.includes("datasets:write")) {
    return NextResponse.json(
      { error: "Insufficient scope: datasets:write required" },
      { status: 403 }
    );
  }

  const { id, sourceId } = await params;
  const { searchParams } = new URL(request.url);
  const updateMode = searchParams.get("updateMode") ?? "replace";

  if (!["replace", "append"].includes(updateMode)) {
    return NextResponse.json(
      { error: "updateMode must be 'replace' or 'append'" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { data: source } = await admin
    .from("data_sources")
    .select("id, dataset_id, owner_id")
    .eq("id", sourceId)
    .eq("dataset_id", id)
    .eq("workspace_id", auth.workspaceId)
    .single();

  if (!source) {
    return NextResponse.json({ error: "Source not found" }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return NextResponse.json(
      { error: "File is required (multipart field 'file')" },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const storagePath = `uploads/${auth.userId}/${id}/${sourceId}/${file.name}`;

  const { error: uploadError } = await admin.storage
    .from("data-files")
    .upload(storagePath, arrayBuffer, {
      contentType: file.type || "application/octet-stream",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Upload failed: ${uploadError.message}` },
      { status: 500 }
    );
  }

  await admin
    .from("data_sources")
    .update({
      file_name: file.name,
      storage_path: storagePath,
      last_updated_at: new Date().toISOString(),
      update_count: source.dataset_id ? undefined : 1,
    })
    .eq("id", sourceId);

  return NextResponse.json({
    success: true,
    source_id: sourceId,
    file_name: file.name,
    update_mode: updateMode,
  });
}
