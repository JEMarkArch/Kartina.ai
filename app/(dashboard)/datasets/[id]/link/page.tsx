import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import LinkingWorkspace from "@/components/linker/LinkingWorkspace";

interface SourceShape {
  id: string;
  file_name: string;
  table_name: string;
  schema_meta: { name: string; original_name: string; type: string }[];
  row_count: number;
}

interface DatasetShape {
  id: string;
  name: string;
  sources: SourceShape[];
}

export default async function LinkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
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
  if (!canAccess(role, "datasets.write")) redirect("/chat");

  type DatasetWithSources = { id: string; name: string; data_sources: SourceShape[] };

  const { data: currentDataset } = await admin
    .from("datasets")
    .select(
      "id, name, data_sources(id, file_name, table_name, schema_meta, row_count)"
    )
    .eq("id", id)
    .eq("workspace_id", clientId)
    .single() as unknown as { data: DatasetWithSources | null };

  if (!currentDataset) notFound();

  const { data: allDatasets } = await admin
    .from("datasets")
    .select(
      "id, name, data_sources(id, file_name, table_name, schema_meta, row_count)"
    )
    .eq("workspace_id", clientId)
    .order("created_at", { ascending: false }) as unknown as { data: DatasetWithSources[] | null };

  const datasets: DatasetShape[] = (allDatasets ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    sources: (d.data_sources ?? []) as SourceShape[],
  }));

  const allSourceIds = (currentDataset.data_sources ?? []).map(
    (s) => s.id
  );

  const { data: existingLinks } = allSourceIds.length
    ? await admin
        .from("column_links")
        .select("*")
        .or(
          `source_a_id.in.(${allSourceIds.join(",")}),source_b_id.in.(${allSourceIds.join(",")})`
        )
    : { data: [] };

  return (
    <div className="container mx-auto py-8">
      <LinkingWorkspace
        currentDatasetId={id}
        datasets={datasets}
        existingLinks={
          (existingLinks ?? []) as {
            id: string;
            source_a_id: string;
            source_b_id: string;
            source_a_col: string;
            source_b_col: string;
            link_type: string;
            ai_confidence: number;
            ai_reasoning: string;
          }[]
        }
      />
    </div>
  );
}
