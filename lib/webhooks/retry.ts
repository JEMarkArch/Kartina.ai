import { createAdminClient } from "@/lib/supabase/admin";
import { signPayload } from "./signer";

interface WebhookRelation {
  url: string;
  secret: string;
  is_active: boolean;
}

export async function retryFailedDeliveries(): Promise<number> {
  const admin = createAdminClient();

  const { data: failed } = await admin
    .from("webhook_deliveries")
    .select("*, webhooks(url, secret, is_active)")
    .eq("status", "failed")
    .lt("attempts", 3)
    .order("created_at", { ascending: true })
    .limit(50);

  if (!failed || failed.length === 0) return 0;

  let retried = 0;

  for (const delivery of failed) {
    const webhook = delivery.webhooks as unknown as WebhookRelation | null;
    if (!webhook?.is_active) continue;

    const body = JSON.stringify(delivery.payload);
    const signature = signPayload(body, webhook.secret);

    let responseCode: number | null = null;
    let status: "success" | "failed" = "failed";

    try {
      const res = await fetch(webhook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": signature,
          "X-Webhook-Event": delivery.event,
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

    await admin
      .from("webhook_deliveries")
      .update({
        status,
        response_code: responseCode,
        attempts: (delivery.attempts ?? 0) + 1,
      })
      .eq("id", delivery.id);

    retried++;
  }

  return retried;
}
