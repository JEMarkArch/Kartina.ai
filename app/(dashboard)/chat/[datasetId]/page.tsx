import { createClient } from "@/lib/supabase/server";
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

  if (!user) {
    notFound();
  }

  const { data: dataset } = await supabase
    .from("datasets")
    .select("id, name, created_at, data_sources(id, file_name, table_name, schema_meta, row_count)")
    .eq("id", datasetId)
    .single();

  if (!dataset) {
    notFound();
  }

  const { data: columnLinks } = await supabase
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
