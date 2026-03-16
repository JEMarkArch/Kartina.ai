import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import type { Json } from "@/lib/supabase/database.types";

export async function GET() {
  const admin = createAdminClient();

  const { data: system } = await admin
    .from("dashboard_templates")
    .select("*")
    .is("owner_id", null);

  let userTemplates: Record<string, unknown>[] = [];
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.readPublished");
    const { data } = await admin
      .from("dashboard_templates")
      .select("*")
      .eq("workspace_id", ctx.clientId);
    userTemplates = data ?? [];
  } catch {
    // Not authenticated or insufficient permissions — skip user templates
  }

  return NextResponse.json({
    system: system ?? [],
    user: userTemplates,
  });
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "dashboards.write");
  } catch (err) {
    return handleClientError(err);
  }

  let body: {
    name: string;
    description?: string;
    category?: string;
    layout: Record<string, unknown>;
    widget_configs: Record<string, unknown>[];
    required_columns: Array<{ name: string; type?: string }>;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { name, description, category, layout, widget_configs, required_columns } = body;

  if (!name || !layout || !Array.isArray(widget_configs)) {
    return NextResponse.json(
      { error: "name, layout, and widget_configs are required" },
      { status: 400 }
    );
  }

  const requiredCols = required_columns ?? [];
  const cols = new Set<string>();
  for (const w of widget_configs) {
    const sql = (w as Record<string, unknown>).source_query;
    if (typeof sql === "string") {
      const matches = sql.match(/\{\{(\w+)\}\}/g);
      if (matches) {
        for (const m of matches) {
          cols.add(m.replace(/\{\{|\}\}/g, ""));
        }
      }
    }
  }
  const extracted = Array.from(cols).map((n) => ({ name: n }));
  const finalRequired =
    requiredCols.length > 0 ? requiredCols : extracted;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("dashboard_templates")
    .insert({
      name,
      description: description ?? null,
      category: category ?? "custom",
      layout: layout as Json,
      widget_configs: widget_configs as unknown as Json,
      required_columns: finalRequired as unknown as Json,
      workspace_id: ctx.clientId,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save template", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: data!.id });
}
