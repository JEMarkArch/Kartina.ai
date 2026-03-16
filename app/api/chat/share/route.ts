import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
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
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { conversationId } = body;

  if (!conversationId) {
    return NextResponse.json(
      { error: "Missing conversationId" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { data: conversation } = await admin
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!conversation) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const shareToken = generateShareToken();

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
