import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";

export async function GET(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.readPublished");
  } catch (err) {
    return handleClientError(err);
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const admin = createAdminClient();

  if (id) {
    const { data, error } = await admin
      .from("dashboards")
      .select(
        "*, widgets(*), datasets(*), data_sources:source_id(id, file_name, table_name, schema_meta)"
      )
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
    }

    return NextResponse.json({ dashboard: data });
  }

  const { data, error } = await admin
    .from("dashboards")
    .select("id, title, scope, widgets(count)")
    .eq("workspace_id", ctx.clientId)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const dashboards = (data ?? []).map((d: any) => ({
    id: d.id,
    title: d.title,
    scope: d.scope,
    widget_count: d.widgets?.[0]?.count ?? 0,
  }));

  return NextResponse.json({ dashboards });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.write");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { title, datasetId, scope } = body;

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("dashboards")
    .insert({
      owner_id: ctx.user.id,
      workspace_id: ctx.clientId,
      title: title || "Untitled Dashboard",
      dataset_id: datasetId || null,
      layout: [],
      filters: [],
      is_public: false,
      scope: scope || "dataset",
    })
    .select("id")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create dashboard" },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: data.id });
}
