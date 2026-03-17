import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { encrypt } from "@/lib/encryption";

export async function GET() {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "connectors");
  } catch (err) {
    return handleClientError(err);
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("data_connectors")
    .select("id, connector_type, config, auto_sync, sync_schedule, dataset_id, last_sync_at, last_sync_status, last_sync_error, created_at")
    .eq("owner_id", ctx.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ connectors: data ?? [] });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "connectors");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const {
    type,
    name,
    settings,
    credentials,
    autoSync = false,
    syncSchedule,
    datasetId: providedDatasetId,
    datasetName,
    filePattern,
  } = body as {
    type: string;
    name?: string;
    settings: Record<string, unknown>;
    credentials: Record<string, string>;
    autoSync?: boolean;
    syncSchedule?: string;
    datasetId?: string;
    datasetName?: string;
    filePattern?: string;
  };

  if (!type || !settings || !credentials) {
    return NextResponse.json(
      { error: "Missing type, settings, or credentials" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  let datasetId = providedDatasetId;

  if (datasetId) {
    const { data: ds } = await admin
      .from("datasets")
      .select("id")
      .eq("id", datasetId)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!ds) {
      return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    }
  } else if (datasetName) {
    const { data: newDs, error: dsError } = await admin
      .from("datasets")
      .insert({
        owner_id: ctx.user.id,
        name: datasetName,
        workspace_id: ctx.clientId,
      })
      .select("id")
      .single();

    if (dsError) {
      return NextResponse.json({ error: dsError.message }, { status: 500 });
    }
    datasetId = newDs.id;
  }

  const credentialsEnc = encrypt(JSON.stringify(credentials));

  const { data: connector, error } = await admin
    .from("data_connectors")
    .insert({
      owner_id: ctx.user.id,
      connector_type: type,
      config: { ...settings, name: name || type } as unknown as import("@/lib/supabase/database.types").Json,
      credentials_enc: credentialsEnc,
      auto_sync: autoSync,
      sync_schedule: syncSchedule ?? null,
      dataset_id: datasetId ?? null,
      file_pattern: filePattern ?? null,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ id: connector.id, datasetId: datasetId ?? null });
}
