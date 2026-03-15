import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encrypt, decrypt } from "@/lib/encryption";

const VALID_PROVIDERS = new Set(["openai", "google"]);

async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function GET() {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: keys } = await admin
    .from("user_api_keys")
    .select("provider")
    .eq("user_id", user.id);

  const providers: Record<string, boolean> = {};
  for (const provider of VALID_PROVIDERS) {
    providers[provider] = keys?.some((k) => k.provider === provider) ?? false;
  }

  return NextResponse.json({ providers });
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { provider, key } = body;

  if (!provider || !VALID_PROVIDERS.has(provider)) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  if (!key || typeof key !== "string" || key.trim().length === 0) {
    return NextResponse.json({ error: "Invalid key" }, { status: 400 });
  }

  const encrypted = encrypt(key.trim());
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("user_api_keys")
    .select("id")
    .eq("user_id", user.id)
    .eq("provider", provider)
    .single();

  if (existing) {
    await admin
      .from("user_api_keys")
      .update({ encrypted_key: encrypted, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
  } else {
    await admin.from("user_api_keys").insert({
      user_id: user.id,
      provider,
      encrypted_key: encrypted,
    });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { provider } = body;

  if (!provider || !VALID_PROVIDERS.has(provider)) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  const admin = createAdminClient();
  await admin
    .from("user_api_keys")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", provider);

  return NextResponse.json({ success: true });
}
