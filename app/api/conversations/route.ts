import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";

export async function GET(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }

  const { searchParams } = new URL(request.url);
  const datasetId = searchParams.get("datasetId");
  const datalake = searchParams.get("datalake") === "true";
  const dashboardId = searchParams.get("dashboardId");

  const admin = createAdminClient();

  let query = admin
    .from("conversations")
    .select("id, title, model_used, pinned, created_at")
    .eq("owner_id", ctx.user.id)
    .eq("workspace_id", ctx.clientId)
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false });

  if (dashboardId) {
    query = query.eq("dashboard_id", dashboardId);
  } else if (datalake) {
    query = query.is("dataset_id", null);
  } else if (datasetId) {
    query = query.eq("dataset_id", datasetId);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    conversations: (data ?? []).map((c: any) => ({
      ...c,
      pinned: c.pinned ?? false,
    })),
  });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { datasetId, datalake, dashboardId } = body;

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("conversations")
    .insert({
      dataset_id: datalake ? null : (datasetId ?? null),
      owner_id: ctx.user.id,
      workspace_id: ctx.clientId,
      title: null,
      model_used: "claude-sonnet-4-20250514",
      pinned: false,
      ...(dashboardId ? { dashboard_id: dashboardId } : {}),
    })
    .select("id, title, model_used, pinned, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create conversation" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    conversation: { ...data, pinned: data.pinned ?? false },
  });
}

export async function PATCH(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { id, title, pinned } = body;

  if (!id) {
    return NextResponse.json({ error: "Missing conversation id" }, { status: 400 });
  }

  const admin = createAdminClient();

  const update: Record<string, unknown> = {};
  if (title !== undefined) update.title = title;
  if (pinned !== undefined) update.pinned = pinned;

  const { error } = await admin
    .from("conversations")
    .update(update)
    .eq("id", id)
    .eq("workspace_id", ctx.clientId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing conversation id" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { error } = await admin
    .from("conversations")
    .delete()
    .eq("id", id)
    .eq("workspace_id", ctx.clientId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
