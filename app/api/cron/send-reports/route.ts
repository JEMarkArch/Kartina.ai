import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();

    const { data: reports } = await admin
      .from("scheduled_reports")
      .select("id, dashboard_id, recipient_email, schedule, last_sent_at")
      .lte("next_run_at", new Date().toISOString());

    const processed: string[] = [];

    for (const report of reports ?? []) {
      const dashboardId = report.dashboard_id!;
      const recipient = report.recipient_email;

      const { data: dashboard } = await admin
        .from("dashboards")
        .select("id, title")
        .eq("id", dashboardId)
        .single();

      if (!dashboard) continue;

      const html = `<h1>${dashboard.title ?? "Dashboard"}</h1><p>Your scheduled report is ready. View it in the app.</p>`;

      processed.push(report.id);
    }

    return NextResponse.json({
      success: true,
      processed: processed.length,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Send reports failed", details: message },
      { status: 500 }
    );
  }
}
