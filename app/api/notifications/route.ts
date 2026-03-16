import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "notifications");
  } catch (err) {
    return handleClientError(err);
  }

  try {
    const admin = createAdminClient();
    const { data: notifications, error } = await admin
      .from("notifications")
      .select("*")
      .or(`workspace_id.eq.${ctx.clientId},owner_id.eq.${ctx.user.id}`)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;

    return NextResponse.json({ notifications });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to fetch notifications", details: message },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "notifications");
  } catch (err) {
    return handleClientError(err);
  }

  try {
    const body = await request.json();
    const { notificationIds } = body as { notificationIds: string[] };

    if (!notificationIds?.length) {
      return NextResponse.json(
        { error: "No notification IDs provided" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { error } = await admin
      .from("notifications")
      .update({ is_read: true })
      .in("id", notificationIds)
      .eq("owner_id", ctx.user.id);

    if (error) throw error;

    return NextResponse.json({ success: true, marked: notificationIds.length });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to mark notifications", details: message },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "notifications");
  } catch (err) {
    return handleClientError(err);
  }

  try {
    const body = await request.json();
    const { dataSourceId, schedule } = body as {
      dataSourceId: string;
      schedule: {
        enabled: boolean;
        frequency: string;
        customIntervalDays?: number;
        gracePeriodHours: number;
        nextDueAt?: string;
      };
    };

    const admin = createAdminClient();

    const { data: existing } = await admin
      .from("data_source_schedules")
      .select("id")
      .eq("data_source_id", dataSourceId)
      .single();

    if (existing) {
      await admin
        .from("data_source_schedules")
        .update({
          is_active: schedule.enabled,
          frequency: schedule.frequency,
          custom_interval_days: schedule.customIntervalDays,
          grace_period_hours: schedule.gracePeriodHours,
          next_due_at: schedule.nextDueAt ?? new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await admin.from("data_source_schedules").insert({
        data_source_id: dataSourceId,
        owner_id: ctx.user.id,
        is_active: schedule.enabled,
        frequency: schedule.frequency,
        custom_interval_days: schedule.customIntervalDays,
        grace_period_hours: schedule.gracePeriodHours,
        next_due_at: schedule.nextDueAt ?? new Date().toISOString(),
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to save schedule", details: message },
      { status: 500 }
    );
  }
}
