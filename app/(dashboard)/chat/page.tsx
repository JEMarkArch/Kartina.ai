import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ChatPageClient from "@/components/chat/ChatPageClient";

export default async function ChatPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: datasets } = await supabase
    .from("datasets")
    .select("id, name, data_sources(id, file_name, table_name, row_count)")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  const datasetList = (datasets ?? []).map((d) => ({
    id: d.id as string,
    name: d.name as string,
    sources: (
      (d.data_sources ?? []) as {
        id: string;
        file_name: string;
        table_name: string;
        row_count: number;
      }[]
    ).map((s) => ({
      id: s.id,
      fileName: s.file_name,
      tableName: s.table_name,
      rowCount: s.row_count ?? 0,
    })),
  }));

  return <ChatPageClient datasets={datasetList} userId={user.id} />;
}
