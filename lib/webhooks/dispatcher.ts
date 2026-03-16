import { createAdminClient } from "@/lib/supabase/admin";
import { signPayload } from "./signer";
import type { Json } from "@/lib/supabase/database.types";

export async function dispatchWebhook(
  event: string,
  payload: Record<string, unknown>,
  ownerId: string
): Promise<void> {
  const admin = createAdminClient();

  const { data: webhooks } = await admin
    .from("webhooks")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("is_active", true)
    .contains("events", [event]);

  if (!webhooks || webhooks.length === 0) return;

  const body = JSON.stringify({ event, data: payload, timestamp: new Date().toISOString() });

  for (const webhook of webhooks) {
    const signature = signPayload(body, webhook.secret);

    let responseCode: number | null = null;
    let status: "success" | "failed" = "failed";

    try {
      const res = await fetch(webhook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": signature,
          "X-Webhook-Event": event,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });

      responseCode = res.status;
      status = res.ok ? "success" : "failed";
    } catch {
      responseCode = null;
      status = "failed";
    }

    await admin.from("webhook_deliveries").insert({
      webhook_id: webhook.id,
      event,
      payload: { event, data: payload } as unknown as Json,
      response_code: responseCode,
      status,
      attempts: 1,
    });

    if (status === "success") {
      await admin
        .from("webhooks")
        .update({ last_triggered_at: new Date().toISOString() })
        .eq("id", webhook.id);
    }
  }
}
