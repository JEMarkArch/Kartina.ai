import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

interface ApiAuthResult {
  userId: string;
  workspaceId: string;
  scopes: string[];
}

export async function authenticateApiKey(
  request: Request
): Promise<ApiAuthResult | null> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer dk_")) return null;

  const rawKey = authHeader.slice(7);
  const keyHash = createHash("sha256").update(rawKey).digest("hex");

  const admin = createAdminClient();

  const { data: apiKey } = await admin
    .from("api_keys")
    .select("id, owner_id, workspace_id, scopes, expires_at")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!apiKey) return null;

  if (apiKey.expires_at && new Date(apiKey.expires_at) < new Date()) {
    return null;
  }

  await admin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKey.id);

  return {
    userId: apiKey.owner_id,
    workspaceId: apiKey.workspace_id,
    scopes: apiKey.scopes ?? [],
  };
}
