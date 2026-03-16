import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import ChatLayout from "@/components/chat/ChatLayout";

interface SchemaMeta {
  name: string;
  original_name: string;
  type: string;
  distinct_count: number;
  sample_values: string[];
}

interface DataSource {
  id: string;
  file_name: string;
  table_name: string;
  schema_meta: SchemaMeta[];
  row_count: number;
}

export default async function ChatPage({
  params,
}: {
  params: Promise<{ datasetId: string }>;
}) {
  const { datasetId } = await params;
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
  if (!canAccess(role, "chat")) redirect("/chat");

  const { data: dataset } = await admin
    .from("datasets")
    .select("id, name, created_at, data_sources(id, file_name, table_name, schema_meta, row_count)")
    .eq("id", datasetId)
    .eq("workspace_id", clientId)
    .single() as unknown as { data: { id: string; name: string; created_at: string; data_sources: DataSource[] } | null };

  if (!dataset) {
    notFound();
  }

  const { data: columnLinks } = await admin
    .from("column_links")
    .select("*")
    .eq("dataset_id", datasetId);

  const viewName = `dv_${datasetId.replace(/-/g, "").slice(0, 12)}`;

  return (
    <div className="h-[calc(100vh-64px)]">
      <ChatLayout
        dataset={{
          id: dataset.id,
          name: dataset.name,
          dataSources: (dataset.data_sources as DataSource[]) ?? [],
          columnLinks: columnLinks ?? [],
          viewName,
        }}
        userId={user.id}
      />
    </div>
  );
}
