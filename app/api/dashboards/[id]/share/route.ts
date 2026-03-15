import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { randomBytes } from "crypto";

function generateShareToken(): string {
  return randomBytes(16).toString("base64url");
}

function getBaseUrl(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  try {
    const url = new URL(request.url);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "";
  }
}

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
  const { data: dashboard } = await supabase
    .from("dashboards")
    .select("id, owner_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const shareToken = generateShareToken();
  const admin = createAdminClient();

  const { error } = await admin
    .from("dashboards")
    .update({ share_token: shareToken, is_public: true })
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Failed to generate share link" },
      { status: 500 }
    );
  }

  const baseUrl = getBaseUrl(request);
  const shareUrl = baseUrl ? `${baseUrl}/shared/dashboard/${shareToken}` : null;

  return NextResponse.json({
    shareToken,
    shareUrl,
    is_public: true,
  });
}

export async function DELETE(
  _request: Request,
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
  const { data: dashboard } = await supabase
    .from("dashboards")
    .select("id, owner_id")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();

  const { error } = await admin
    .from("dashboards")
    .update({ share_token: null, is_public: false })
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Failed to remove share link" },
      { status: 500 }
    );
  }

  return NextResponse.json({ is_public: false, share_token: null });
}

export async function GET(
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
  const { data: dashboard } = await supabase
    .from("dashboards")
    .select("id, owner_id, is_public, share_token")
    .eq("id", id)
    .single();

  if (!dashboard || dashboard.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const baseUrl = getBaseUrl(request);
  const shareUrl =
    dashboard.share_token && baseUrl
      ? `${baseUrl}/shared/dashboard/${dashboard.share_token}`
      : null;

  return NextResponse.json({
    is_public: dashboard.is_public ?? false,
    share_token: dashboard.share_token,
    share_url: shareUrl,
  });
}
