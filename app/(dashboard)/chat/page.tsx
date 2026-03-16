import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import ChatPageClient from "@/components/chat/ChatPageClient";

export default async function ChatPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const clientId = await resolveClientId(user.id);
  if (!clientId) redirect("/login");

  const admin = createAdminClient();
  const { data: membership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", clientId)
    .eq("user_id", user.id)
    .single();

  const role = (membership?.role ?? "viewer") as ClientRole;
  if (!canAccess(role, "chat")) redirect("/login");

  const { data: datasets } = await admin
    .from("datasets")
    .select("id, name, data_sources(id, file_name, table_name, row_count)")
    .eq("workspace_id", clientId)
    .order("created_at", { ascending: false }) as unknown as {
      data: { id: string; name: string; data_sources: { id: string; file_name: string; table_name: string; row_count: number }[] }[] | null;
    };

  const datasetList = (datasets ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    sources: (d.data_sources ?? []).map((s) => ({
      id: s.id,
      fileName: s.file_name,
      tableName: s.table_name,
      rowCount: s.row_count ?? 0,
    })),
  }));

  return <ChatPageClient datasets={datasetList} userId={user.id} />;
}
