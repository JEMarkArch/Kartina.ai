import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { getConnectorProvider } from "@/lib/connectors/registry";
import type { DecryptedCredentials } from "@/lib/connectors/types";

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "connectors");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { type, settings, credentials } = body as {
    type: string;
    settings: Record<string, unknown>;
    credentials: DecryptedCredentials;
  };

  if (!type || !settings || !credentials) {
    return NextResponse.json(
      { error: "Missing type, settings, or credentials" },
      { status: 400 }
    );
  }

  const provider = getConnectorProvider(type);
  if (!provider) {
    return NextResponse.json(
      { success: false, message: `Unknown connector type: ${type}` },
      { status: 400 }
    );
  }

  try {
    const result = await provider.testConnection(settings, credentials);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connection test failed";
    return NextResponse.json({ success: false, message });
  }
}
