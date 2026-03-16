import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Navbar from "@/components/shared/Navbar";
import { ClientProvider, type ClientInfo } from "@/components/providers/ClientProvider";
import type { ClientRole } from "@/lib/permissions";

const CLIENT_COOKIE = "kartina_client_id";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();

  // Fetch user's workspace memberships
  const { data: memberships } = await admin
    .from("workspace_members")
    .select("workspace_id, role, workspaces(id, name, slug)")
    .eq("user_id", user.id);

  let clientsList: ClientInfo[] = ((memberships ?? []) as unknown as Array<{
    workspace_id: string;
    role: string;
    workspaces: Record<string, unknown> | Record<string, unknown>[];
  }>).map((m) => {
    const ws = Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces;
    return {
      id: ws?.id as string,
      name: ws?.name as string,
      slug: ws?.slug as string,
      role: m.role as ClientRole,
    };
  });

  // Auto-provision a "Default" client if user has none
  if (clientsList.length === 0) {
    const slug = "default-" + user.id;
    const { data: newWs } = await admin
      .from("workspaces")
      .insert({ name: "Default", slug, owner_id: user.id })
      .select()
      .single();

    if (newWs) {
      await admin.from("workspace_members").insert({
        workspace_id: newWs.id,
        user_id: user.id,
        role: "admin",
        invited_by: user.id,
      });
      clientsList = [
        {
          id: newWs.id,
          name: newWs.name,
          slug: newWs.slug,
          role: "admin" as ClientRole,
        },
      ];
    }
  }

  // Determine the initial selected client from cookie
  const cookieStore = await cookies();
  const cookieClientId = cookieStore.get(CLIENT_COOKIE)?.value;
  const initialClientId =
    clientsList.find((c) => c.id === cookieClientId)?.id ??
    clientsList[0]?.id;

  return (
    <ClientProvider
      initialClients={clientsList}
      initialClientId={initialClientId}
    >
      <div className="flex min-h-screen flex-col">
        <Navbar user={user} />
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </ClientProvider>
  );
}
