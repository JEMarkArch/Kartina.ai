import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeQuery } from "@/lib/sql/query-executor";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; widgetId: string }> }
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

  const { id, widgetId } = await params;
  const admin = createAdminClient();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .single();

  if (!dashboard) {
    return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
  }

  const { data: widget } = await admin
    .from("widgets")
    .select("id, source_query")
    .eq("id", widgetId)
    .eq("dashboard_id", id)
    .single();

  if (!widget) {
    return NextResponse.json({ error: "Widget not found" }, { status: 404 });
  }

  if (!widget.source_query) {
    return NextResponse.json(
      { error: "Widget has no source query" },
      { status: 400 }
    );
  }

  try {
    const { columns, rows, rowCount } = await executeQuery(
      widget.source_query,
      auth.userId
    );
    return NextResponse.json({ columns, rows, rowCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Query execution failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
