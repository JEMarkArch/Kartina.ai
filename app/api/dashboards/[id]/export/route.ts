import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { buildDashboardHtml } from "@/lib/export/pdf";

// Production would use Browserless API or Puppeteer for server-side PDF/PNG generation.

export async function POST(
  request: Request,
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
  const body = await request.json().catch(() => ({}));
  const format = body.format as "pdf" | "png" | undefined;

  const admin = createAdminClient();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("id, title, workspace_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.workspace_id !== ctx.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: widgets } = await admin
    .from("widgets")
    .select("*")
    .eq("dashboard_id", id);

  const chartWidgets = (widgets ?? []).filter((w) => w.widget_type === "chart");
  const chartDataMap: Record<string, Record<string, unknown>[]> = {};

  for (const w of chartWidgets) {
    if (!w.source_query) continue;
    const { data } = await admin.rpc("execute_query", {
      query_text: w.source_query,
    });
    if (Array.isArray(data)) chartDataMap[w.id] = data as unknown as Record<string, unknown>[];
  }

  const html = buildDashboardHtml(
    { id: dashboard.id, name: dashboard.title ?? undefined },
    (widgets ?? []) as unknown as Parameters<typeof buildDashboardHtml>[1],
    chartDataMap
  );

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
