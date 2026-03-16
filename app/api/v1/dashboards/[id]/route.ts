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

  if (!auth.scopes.includes("dashboards:read")) {
    return NextResponse.json(
      { error: "Insufficient scope: dashboards:read required" },
      { status: 403 }
    );
  }

  const { id } = await params;
  const admin = createAdminClient();

  const { data: dashboard, error } = await admin
    .from("dashboards")
    .select("id, title, dataset_id, layout, filters, is_public, created_at, updated_at")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .single();

  if (error || !dashboard) {
    return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
  }

  const { data: widgets } = await admin
    .from("widgets")
    .select("id, widget_type, chart_config, text_content, source_query, position, style_overrides")
    .eq("dashboard_id", id);

  return NextResponse.json({
    dashboard: {
      ...dashboard,
      widgets: widgets ?? [],
    },
  });
}
