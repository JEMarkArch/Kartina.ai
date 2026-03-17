import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Calendar,
  FileSpreadsheet,
  Link2,
  MessageSquare,
  Plus,
} from "lucide-react";
import UploadDialog from "@/components/upload/UploadDialog";
import DatasetTabs from "@/components/datasets/DatasetTabs";
import DeleteDatasetButton from "@/components/datasets/DeleteDatasetButton";

interface SchemaMeta {
  name: string;
  original_name: string;
  type: string;
  distinct_count: number;
  min: string | number | null;
  max: string | number | null;
  sample_values: string[];
}

interface DataSource {
  id: string;
  file_name: string;
  file_type: string;
  table_name: string;
  schema_meta: SchemaMeta[];
  row_count: number;
  last_updated_at: string;
  created_at: string;
  ingestion_status: string | null;
  schema_issues: unknown[] | null;
  storage_path: string | null;
}

interface ColumnLink {
  id: string;
  source_a_id: string;
  source_b_id: string;
  source_a_col: string;
  source_b_col: string;
  link_type: string;
  ai_confidence: number;
  excluded_columns?: { source_id: string; column: string }[];
}

interface Dataset {
  id: string;
  name: string;
  created_at: string;
  data_sources: DataSource[];
}

export default async function DatasetDetailPage({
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
  if (!canAccess(role, "datasets.read")) redirect("/chat");

  const canWrite = canAccess(role, "datasets.write");

  const { data: dataset } = await admin
    .from("datasets")
    .select("*, data_sources(*)")
    .eq("id", id)
    .eq("workspace_id", clientId)
    .single() as unknown as { data: Dataset | null };

  if (!dataset) notFound();

  const ds = dataset;

  const sourceIds = ds.data_sources.map((s) => s.id);
  const { data: links } = sourceIds.length
    ? await admin
        .from("column_links")
        .select("*")
        .or(
          `source_a_id.in.(${sourceIds.join(",")}),source_b_id.in.(${sourceIds.join(",")})`
        )
    : { data: [] };

  const columnLinks = (links ?? []) as ColumnLink[];

  // Fetch remote datasets involved in joins (other side of the wire)
  const remoteSourceIds = new Set<string>();
  for (const link of columnLinks) {
    if (!sourceIds.includes(link.source_a_id)) remoteSourceIds.add(link.source_a_id);
    if (!sourceIds.includes(link.source_b_id)) remoteSourceIds.add(link.source_b_id);
  }

  interface RemoteDataset {
    id: string;
    name: string;
    schema: { name: string; original_name?: string; type: string }[];
    totalRows: number;
    fileCount: number;
  }

  // Map source IDs → dataset IDs (for local + remote)
  const srcToDsMap = new Map<string, string>();
  for (const src of ds.data_sources) srcToDsMap.set(src.id, id);

  const connectedDatasets: RemoteDataset[] = [];
  if (remoteSourceIds.size > 0) {
    const { data: remoteSources } = await admin
      .from("data_sources")
      .select("id, dataset_id, schema_meta, row_count")
      .in("id", Array.from(remoteSourceIds));

    for (const rs of (remoteSources ?? []) as { id: string; dataset_id: string; schema_meta: unknown; row_count: number }[]) {
      srcToDsMap.set(rs.id, rs.dataset_id);
    }

    const remoteDatasetIds = new Set(
      ((remoteSources ?? []) as { dataset_id: string }[]).map((s) => s.dataset_id)
    );

    if (remoteDatasetIds.size > 0) {
      const { data: remoteDsList } = await admin
        .from("datasets")
        .select("id, name, data_sources(id, schema_meta, row_count)")
        .in("id", Array.from(remoteDatasetIds)) as unknown as {
          data: { id: string; name: string; data_sources: { id: string; schema_meta: { name: string; original_name?: string; type: string }[]; row_count: number }[] }[] | null;
        };

      for (const rds of remoteDsList ?? []) {
        const rdsSources = (rds.data_sources ?? []) as {
          id: string;
          schema_meta: { name: string; original_name?: string; type: string }[];
          row_count: number;
        }[];
        const colMap = new Map<string, { name: string; original_name?: string; type: string }>();
        for (const src of rdsSources) {
          for (const col of src.schema_meta ?? []) {
            if (!colMap.has(col.name)) colMap.set(col.name, col);
          }
        }
        connectedDatasets.push({
          id: rds.id,
          name: rds.name,
          schema: Array.from(colMap.values()),
          totalRows: rdsSources.reduce((s: number, src: { row_count: number }) => s + (src.row_count ?? 0), 0),
          fileCount: rdsSources.length,
        });
      }
    }
  }

  // Extract excluded columns from all links, mapped to dataset level
  const excludedColSet = new Set<string>();
  const excludedColumns: { datasetId: string; column: string }[] = [];
  for (const link of columnLinks) {
    for (const e of link.excluded_columns ?? []) {
      const dsId = srcToDsMap.get(e.source_id) ?? e.source_id;
      const key = `${dsId}::${e.column}`;
      if (!excludedColSet.has(key)) {
        excludedColSet.add(key);
        excludedColumns.push({ datasetId: dsId, column: e.column });
      }
    }
  }

  // Fetch taxonomies + violation counts for this dataset's sources
  const { data: taxonomiesRaw } = sourceIds.length
    ? await admin
        .from("dimension_taxonomies")
        .select("*")
        .in("data_source_id", sourceIds)
    : { data: [] };

  const taxonomyRows = (taxonomiesRaw ?? []) as Array<{
    id: string;
    column_name: string;
    delimiter: string;
    delimiter_mode: string | null;
    position_delimiters: unknown;
    expected_levels: number | null;
    level_definitions: unknown;
    violation_mode: string | null;
    data_source_id: string | null;
  }>;

  const taxonomies = [];
  for (const tax of taxonomyRows) {
    const { count } = await admin
      .from("taxonomy_violations")
      .select("id", { count: "exact", head: true })
      .eq("taxonomy_id", tax.id)
      .eq("status", "open");

    taxonomies.push({
      ...tax,
      violation_count: count ?? 0,
    });
  }

  const createdAt = new Date(ds.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{ds.name}</h1>
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            Created {createdAt}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <Link href={`/datasets/${ds.id}/link`}>
              <Button variant="outline" size="sm">
                <Link2 className="mr-1.5 h-4 w-4" />
                Join Data
                {columnLinks.length > 0 && (
                  <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {columnLinks.length}
                  </span>
                )}
              </Button>
            </Link>
          )}
          <Link href={`/chat/${ds.id}`}>
            <Button variant="outline" size="sm">
              <MessageSquare className="mr-1.5 h-4 w-4" />
              Open in Chat
            </Button>
          </Link>
          {canWrite && (
            <>
              <UploadDialog datasetId={ds.id} datasetName={ds.name}>
                <Button size="sm">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add File
                </Button>
              </UploadDialog>
              <DeleteDatasetButton
                datasetId={ds.id}
                datasetName={ds.name}
                sourceCount={ds.data_sources.length}
                joinCount={columnLinks.length}
              />
            </>
          )}
        </div>
      </div>

      {ds.data_sources.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12">
            <FileSpreadsheet className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No data sources yet. Upload a file to get started.
            </p>
          </CardContent>
        </Card>
      ) : (
        <DatasetTabs
          datasetId={ds.id}
          datasetName={ds.name}
          sources={ds.data_sources.map((source) => ({
            id: source.id,
            fileName: source.file_name,
            fileType: source.file_type,
            tableName: source.table_name,
            schemaMeta: source.schema_meta ?? [],
            rowCount: source.row_count,
            lastUpdatedAt: source.last_updated_at,
            ingestionStatus: source.ingestion_status,
            schemaIssues: source.schema_issues as unknown[] | null,
            storagePath: source.storage_path,
          }))}
          columnLinks={columnLinks}
          connectedDatasets={connectedDatasets}
          excludedColumns={excludedColumns}
          taxonomies={taxonomies}
        />
      )}
    </div>
  );
}
