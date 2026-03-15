import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: system } = await supabase
    .from("dashboard_templates")
    .select("*")
    .is("owner_id", null);

  let userTemplates: Record<string, unknown>[] = [];
  if (user) {
    const { data } = await supabase
      .from("dashboard_templates")
      .select("*")
      .eq("owner_id", user.id);
    userTemplates = data ?? [];
  }

  return NextResponse.json({
    system: system ?? [],
    user: userTemplates,
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const { data, error } = await supabase
    .from("dashboard_templates")
    .insert({
      name,
      description: description ?? null,
      category: category ?? "custom",
      layout,
      widget_configs,
      required_columns: finalRequired,
      owner_id: user.id,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save template", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: data.id });
}
