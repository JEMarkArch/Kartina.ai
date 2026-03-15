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

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { conversationId } = body;

  if (!conversationId) {
    return NextResponse.json(
      { error: "Missing conversationId" },
      { status: 400 }
    );
  }

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, owner_id")
    .eq("id", conversationId)
    .single();

  if (!conversation || conversation.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const shareToken = generateShareToken();
  const admin = createAdminClient();

  const { error } = await admin
    .from("conversations")
    .update({ share_token: shareToken })
    .eq("id", conversationId);

  if (error) {
    return NextResponse.json(
      { error: "Failed to generate share link" },
      { status: 500 }
    );
  }

  const baseUrl = getBaseUrl(request);
  const shareUrl = baseUrl ? `${baseUrl}/shared/chat/${shareToken}` : null;

  return NextResponse.json({
    shareUrl,
    shareToken,
  });
}
