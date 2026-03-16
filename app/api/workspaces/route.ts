import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole, isValidRole } from "@/lib/permissions";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action");

  if (action === "members") {
    const workspaceId = searchParams.get("workspaceId");
    if (!workspaceId) {
      return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data: callerMembership } = await admin
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id)
      .single();

    if (!callerMembership) {
      return NextResponse.json({ error: "Not a member of this workspace" }, { status: 403 });
    }

    const { data: members, error } = await admin
      .from("workspace_members")
      .select("id, user_id, role, joined_at")
      .eq("workspace_id", workspaceId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const emailMap: Record<string, string> = {};
    try {
      for (const m of members ?? []) {
        if (!m.user_id) continue;
        const { data: { user: u } } = await admin.auth.admin.getUserById(m.user_id);
        if (u?.email) emailMap[m.user_id] = u.email;
      }
    } catch {
      // Fallback: emails will be null
    }

    const enriched = (members ?? []).map((m) => ({
      ...m,
      email: (m.user_id ? emailMap[m.user_id] : null) ?? null,
    }));

    return NextResponse.json({ members: enriched });
  }

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("workspace_members")
    .select("workspace_id, role, workspaces(id, name, slug, owner_id, settings)")
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const workspaces = ((data ?? []) as unknown as Array<{ workspace_id: string; role: string; workspaces: Record<string, unknown> | Record<string, unknown>[] }>).map((m) => {
    const ws = Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces;
    return { ...(ws as Record<string, unknown>), role: m.role };
  });

  return NextResponse.json({ workspaces });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { name } = body;

  if (!name?.trim()) {
    return NextResponse.json(
      { error: "Name is required" },
      { status: 400 }
    );
  }

  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    + "-" + Date.now().toString(36);

  const admin = createAdminClient();

  const { data: workspace, error } = await admin
    .from("workspaces")
    .insert({
      name: name.trim(),
      slug,
      owner_id: user.id,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await admin.from("workspace_members").insert({
    workspace_id: workspace.id,
    user_id: user.id,
    role: "admin",
    invited_by: user.id,
  });

  return NextResponse.json({ workspace }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { action, workspaceId } = body;
  const admin = createAdminClient();

  const { data: membership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .single();

  if (!membership || membership.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (action === "invite") {
    const { email, role } = body;

    if (!email || !isValidRole(role)) {
      return NextResponse.json(
        { error: "Valid email and role (admin/editor/reviewer/viewer) are required" },
        { status: 400 }
      );
    }

    const { data: invitedUsers } = await (admin
      .from("auth.users" as any) as any)
      .select("id")
      .eq("email", email)
      .limit(1) as { data: { id: string }[] | null };

    const targetUserId = invitedUsers?.[0]?.id;
    if (!targetUserId) {
      return NextResponse.json(
        { error: "User not found. They must sign up first." },
        { status: 404 }
      );
    }

    const { error } = await admin.from("workspace_members").upsert(
      {
        workspace_id: workspaceId,
        user_id: targetUserId,
        role,
        invited_by: user.id,
      },
      { onConflict: "workspace_id,user_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  }

  if (action === "update_role") {
    const { memberId, role } = body;

    if (!["editor", "viewer"].includes(role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    const { error } = await admin
      .from("workspace_members")
      .update({ role })
      .eq("id", memberId)
      .eq("workspace_id", workspaceId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  }

  if (action === "remove_member") {
    const { memberId } = body;

    const { error } = await admin
      .from("workspace_members")
      .delete()
      .eq("id", memberId)
      .eq("workspace_id", workspaceId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  }

  if (action === "rename") {
    const { name } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const { error } = await admin
      .from("workspaces")
      .update({ name: name.trim() })
      .eq("id", workspaceId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
