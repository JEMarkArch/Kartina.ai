import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";

interface SchemaMeta {
  name: string;
  original_name?: string;
  type: string;
}

export async function GET() {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.read");
  } catch (err) {
    return handleClientError(err);
  }

  const admin = createAdminClient();

  const { data: datasets } = await admin
    .from("datasets")
    .select("id, name, created_at, data_sources(id, file_name, table_name, schema_meta, row_count)")
    .eq("workspace_id", ctx.clientId)
    .order("created_at", { ascending: false });

  const datasetIds = (datasets ?? []).map((d) => d.id);
  const { data: allLinks } = datasetIds.length > 0
    ? await admin
        .from("column_links")
        .select("*")
        .in("dataset_id", datasetIds)
    : { data: [] };

  const links = allLinks ?? [];

  // Map sourceId → datasetId
  const sourceToDataset = new Map<string, string>();
  for (const ds of datasets ?? []) {
    for (const src of (ds.data_sources ?? []) as { id: string }[]) {
      sourceToDataset.set(src.id, ds.id);
    }
  }

  // Build unified schema per dataset (merge all sources' schemas)
  const datasetInfos = (datasets ?? []).map((ds) => {
    const sources = (ds.data_sources ?? []) as unknown as {
      id: string;
      file_name: string;
      table_name: string;
      schema_meta: SchemaMeta[];
      row_count: number;
    }[];

    const colMap = new Map<string, SchemaMeta>();
    for (const src of sources) {
      for (const col of src.schema_meta ?? []) {
        if (!colMap.has(col.name)) {
          colMap.set(col.name, col);
        }
      }
    }

    const totalRows = sources.reduce((s, src) => s + (src.row_count ?? 0), 0);

    return {
      id: ds.id,
      name: ds.name,
      fileCount: sources.length,
      files: sources.map((s) => ({
        id: s.id,
        fileName: s.file_name,
        rowCount: s.row_count,
      })),
      schema: Array.from(colMap.values()),
      totalRows,
      firstSourceId: sources[0]?.id ?? null,
    };
  });

  // Convert column_links to dataset-level links
  // Multiple file-level links between the same dataset pair / same columns → dedupe
  const datasetLinkKey = (dsA: string, colA: string, dsB: string, colB: string, type: string) => {
    const [lo, hi] = [dsA, dsB].sort();
    if (lo === dsA) return `${lo}::${colA}::${hi}::${colB}::${type}`;
    return `${lo}::${colB}::${hi}::${colA}::${type}`;
  };

  const seen = new Set<string>();
  const datasetLinks: {
    id: string;
    datasetAId: string;
    datasetBId: string;
    colA: string;
    colB: string;
    linkType: string;
  }[] = [];

  for (const link of links) {
    const dsA = sourceToDataset.get(link.source_a_id ?? "");
    const dsB = sourceToDataset.get(link.source_b_id ?? "");
    if (!dsA || !dsB) continue;

    const key = datasetLinkKey(dsA, link.source_a_col ?? "", dsB, link.source_b_col ?? "", link.link_type ?? "inner");
    if (seen.has(key)) continue;
    seen.add(key);

    datasetLinks.push({
      id: link.id,
      datasetAId: dsA,
      datasetBId: dsB,
      colA: link.source_a_col ?? "",
      colB: link.source_b_col ?? "",
      linkType: link.link_type ?? "inner",
    });
  }

  // Collect all excluded columns from all links, mapped to dataset level
  const excludedColumns: { datasetId: string; column: string }[] = [];
  const excludedSeen = new Set<string>();
  for (const link of links) {
    const excl = (link.excluded_columns ?? []) as { source_id: string; column: string }[];
    for (const e of excl) {
      const dsId = sourceToDataset.get(e.source_id);
      if (!dsId) continue;
      const key = `${dsId}::${e.column}`;
      if (excludedSeen.has(key)) continue;
      excludedSeen.add(key);
      excludedColumns.push({ datasetId: dsId, column: e.column });
    }
  }

  // Stats
  const totalDatasets = datasetInfos.length;
  const totalSources = datasetInfos.reduce((s, d) => s + d.fileCount, 0);
  const totalLinks = datasetLinks.length;
  const totalRows = datasetInfos.reduce((s, d) => s + d.totalRows, 0);

  // Raw source data for chat and preview
  const allSources = (datasets ?? []).flatMap((ds) =>
    ((ds.data_sources ?? []) as {
      id: string;
      file_name: string;
      table_name: string;
      schema_meta: unknown[];
      row_count: number;
    }[]).map((src) => ({
      id: src.id,
      fileName: src.file_name,
      tableName: src.table_name,
      schemaMeta: src.schema_meta,
      rowCount: src.row_count,
      datasetId: ds.id,
      datasetName: ds.name,
    }))
  );

  return NextResponse.json({
    stats: { totalDatasets, totalSources, totalLinks, totalRows },
    datasetInfos,
    datasetLinks,
    excludedColumns,
    allSources,
    columnLinks: links.map((l) => ({
      id: l.id,
      sourceAId: l.source_a_id ?? "",
      sourceBId: l.source_b_id ?? "",
      sourceACol: l.source_a_col ?? "",
      sourceBCol: l.source_b_col ?? "",
      linkType: l.link_type ?? "inner",
    })),
  });
}
