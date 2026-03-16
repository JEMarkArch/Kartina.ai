import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import type { ClientRole } from "@/lib/permissions";
import { ForbiddenError } from "@/lib/permissions";
import type { User } from "@supabase/supabase-js";

export const CLIENT_COOKIE = "kartina_client_id";

export interface ClientContext {
  user: User;
  clientId: string;
  clientName: string;
  role: ClientRole;
}

/**
 * Server-side helper that authenticates the user, reads the selected
 * client from the cookie, validates workspace membership, and returns
 * the context needed by every API route.
 */
export async function getClientContext(): Promise<ClientContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthError();
  }

  const admin = createAdminClient();
  const cookieStore = await cookies();
  let clientId = cookieStore.get(CLIENT_COOKIE)?.value;

  if (clientId) {
    const { data: membership } = await admin
      .from("workspace_members")
      .select("role, workspaces(id, name)")
      .eq("workspace_id", clientId)
      .eq("user_id", user.id)
      .single();

    if (membership) {
      const ws = Array.isArray(membership.workspaces)
        ? membership.workspaces[0]
        : membership.workspaces;
      return {
        user,
        clientId,
        clientName: (ws as { id: string; name: string })?.name ?? "Unknown",
        role: membership.role as ClientRole,
      };
    }
  }

  // Cookie missing or invalid — fall back to user's first workspace
  const { data: memberships } = await admin
    .from("workspace_members")
    .select("workspace_id, role, workspaces(id, name)")
    .eq("user_id", user.id)
    .limit(1);

  const first = memberships?.[0];
  if (!first) {
    throw new NoClientError();
  }

  const ws = Array.isArray(first.workspaces)
    ? first.workspaces[0]
    : first.workspaces;

  return {
    user,
    clientId: first.workspace_id,
    clientName: (ws as { id: string; name: string })?.name ?? "Unknown",
    role: first.role as ClientRole,
  };
}

/**
 * Lightweight helper for Server Component pages.
 * Resolves the client ID from the cookie, falling back to the user's
 * first workspace membership. Returns null only if the user has no workspaces.
 */
export async function resolveClientId(userId: string): Promise<string | null> {
  const cookieStore = await cookies();
  const fromCookie = cookieStore.get(CLIENT_COOKIE)?.value;
  if (fromCookie) return fromCookie;

  const admin = createAdminClient();
  const { data } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .limit(1)
    .single();

  return data?.workspace_id ?? null;
}

export class AuthError extends Error {
  status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "AuthError";
  }
}

export class NoClientError extends Error {
  status = 404;
  constructor() {
    super("No client workspace found");
    this.name = "NoClientError";
  }
}

/**
 * Wraps getClientContext for API route handlers with automatic
 * error responses for auth / permission failures.
 */
export function handleClientError(
  err: unknown
): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof NoClientError) {
    return NextResponse.json(
      { error: "No client workspace found. Please create one first." },
      { status: 404 }
    );
  }
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}
