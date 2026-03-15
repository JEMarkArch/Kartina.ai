import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { buildDashboardHtml } from "@/lib/export/pdf";

// Production would use Browserless API or Puppeteer for server-side PDF/PNG generation.

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const format = body.format as "pdf" | "png" | undefined;

  const { data: dashboard } = await supabase
    .from("dashboards")
    .select("id, name, owner_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: widgets } = await supabase
    .from("widgets")
    .select("*")
    .eq("dashboard_id", id);

  const chartWidgets = (widgets ?? []).filter((w: { widget_type: string }) => w.widget_type === "chart");
  const chartDataMap: Record<string, Record<string, unknown>[]> = {};
  const admin = createAdminClient();

  for (const w of chartWidgets) {
    if (!w.source_query) continue;
    const { data } = await admin.rpc("execute_query", {
      query_text: w.source_query,
    });
    if (Array.isArray(data)) chartDataMap[w.id] = data;
  }

  const html = buildDashboardHtml(dashboard, widgets ?? [], chartDataMap);

  if (format === "pdf" || format === "png") {
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `inline; filename="dashboard-${id}.html"`,
      },
    });
  }

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="dashboard-${id}.html"`,
    },
  });
}
