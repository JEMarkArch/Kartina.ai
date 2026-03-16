import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const now = new Date().toISOString();

    const { data: staleSchedules, error } = await admin
      .from("data_source_schedules")
      .select("id, data_source_id, next_due_at, grace_period_hours, last_notified_at")
      .not("next_due_at", "is", null)
      .eq("is_active", true);

    if (error) throw error;

    const overdueSchedules = (staleSchedules || []).filter((s) => {
      const dueDate = new Date(s.next_due_at);
      const graceMs = (s.grace_period_hours || 0) * 3600000;
      const effectiveDeadline = new Date(dueDate.getTime() + graceMs);
      const isOverdue = effectiveDeadline < new Date(now);
      const notYetNotified =
        !s.last_notified_at ||
        new Date(s.last_notified_at) < new Date(s.next_due_at);
      return isOverdue && notYetNotified;
    });

    const notifications = [];

    for (const schedule of overdueSchedules) {
      const { data: source } = await admin
        .from("data_sources")
        .select("id, file_name, owner_id, dataset_id, datasets(name)")
        .eq("id", schedule.data_source_id!)
        .single();

      if (!source) continue;

      const dsName =
        ((source.datasets as unknown as { name: string }[] | null)?.[0]?.name) ?? source.file_name ?? "Data source";

      const { data: notification } = await admin
        .from("notifications")
        .insert({
          owner_id: source.owner_id,
          type: "stale_data",
          title: "Data source needs updating",
          body: `"${dsName}" is past its scheduled update date.`,
          metadata: {
            data_source_id: schedule.data_source_id,
            schedule_id: schedule.id,
          },
        })
        .select()
        .single();

      if (notification) {
        notifications.push(notification);
      }

      await admin
        .from("data_source_schedules")
        .update({ last_notified_at: now })
        .eq("id", schedule.id);
    }

    return NextResponse.json({
      checked: staleSchedules?.length || 0,
      overdue: overdueSchedules.length,
      notifications_created: notifications.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Freshness check failed", details: message },
      { status: 500 }
    );
  }
}
