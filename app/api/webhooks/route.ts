import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomBytes } from "crypto";

export async function GET() {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "settings");

    const admin = createAdminClient();

    const { data, error } = await admin
      .from("webhooks")
      .select("id, name, url, events, is_active, last_triggered_at, created_at")
      .eq("workspace_id", ctx.clientId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ webhooks: data });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "settings");

    const body = await request.json();
    const { name, url, events } = body;

    if (!name?.trim() || !url?.trim() || !Array.isArray(events) || events.length === 0) {
      return NextResponse.json(
        { error: "name, url, and events[] are required" },
        { status: 400 }
      );
    }

    const secret = randomBytes(32).toString("hex");
    const admin = createAdminClient();

    const { data, error } = await admin
      .from("webhooks")
      .insert({
        owner_id: ctx.user.id,
        workspace_id: ctx.clientId,
        name: name.trim(),
        url: url.trim(),
        events,
        secret,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ webhook: { ...data, secret } }, { status: 201 });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "settings");

    const body = await request.json();
    const { id, ...updates } = body;

    if (!id) {
      return NextResponse.json({ error: "Webhook id is required" }, { status: 400 });
    }

    const allowed = ["name", "url", "events", "is_active"];
    const filtered: Record<string, unknown> = {};
    for (const key of allowed) {
      if (key in updates) filtered[key] = updates[key];
    }

    const admin = createAdminClient();

    const { data, error } = await admin
      .from("webhooks")
      .update(filtered)
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ webhook: data });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "settings");

    const { id } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "Webhook id is required" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { error } = await admin
      .from("webhooks")
      .delete()
      .eq("id", id)
      .eq("workspace_id", ctx.clientId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleClientError(err);
  }
}
