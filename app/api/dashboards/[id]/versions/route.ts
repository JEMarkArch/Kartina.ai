import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.readPublished");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const admin = createAdminClient();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("id, workspace_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.workspace_id !== ctx.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await admin
    .from("dashboard_versions")
    .select("*")
    .eq("dashboard_id", id)
    .order("version_number", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ versions: data });
}

function generateChangeSummary(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>
): string {
  if (!prev) return "Initial version";

  const changes: string[] = [];
  const prevWidgets = Array.isArray(prev.widgets) ? prev.widgets.length : 0;
  const nextWidgets = Array.isArray(next.widgets) ? next.widgets.length : 0;

  if (nextWidgets > prevWidgets) {
    changes.push(`Added ${nextWidgets - prevWidgets} widget(s)`);
  } else if (nextWidgets < prevWidgets) {
    changes.push(`Removed ${prevWidgets - nextWidgets} widget(s)`);
  }

  if (JSON.stringify(prev.layout) !== JSON.stringify(next.layout)) {
    changes.push("Layout updated");
  }

  if (JSON.stringify(prev.filters) !== JSON.stringify(next.filters)) {
    changes.push("Filters changed");
  }

  return changes.length > 0 ? changes.join(", ") : "Minor changes";
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.write");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const admin = createAdminClient();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("id, workspace_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.workspace_id !== ctx.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const { snapshot, changeSummary } = body;

  if (!snapshot) {
    return NextResponse.json(
      { error: "snapshot is required" },
      { status: 400 }
    );
  }

  const { data: latest } = await admin
    .from("dashboard_versions")
    .select("version_number, snapshot")
    .eq("dashboard_id", id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = (latest?.version_number ?? 0) + 1;

  const summary =
    changeSummary || generateChangeSummary((latest?.snapshot ?? null) as Record<string, unknown> | null, snapshot);

  const { data, error } = await admin
    .from("dashboard_versions")
    .insert({
      dashboard_id: id,
      workspace_id: ctx.clientId,
      owner_id: ctx.user.id,
      version_number: nextVersion,
      snapshot,
      change_summary: summary,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ version: data }, { status: 201 });
}
