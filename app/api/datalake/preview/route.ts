import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";
import { buildDatasetUnionSql, type OverlapMode } from "@/lib/sql/build-dataset-union";

const NUMERIC_TYPES = new Set([
  "integer", "int", "int4", "int8", "bigint", "smallint",
  "numeric", "decimal", "real", "float", "float4", "float8",
  "double precision", "double", "number", "money",
]);

const DEFAULT_AGG_FOR_NUMERIC = "SUM";

interface SchemaMeta {
  name: string;
  original_name?: string;
  type: string;
}

interface ColumnSetting {
  column_name: string;
  aggregation: string | null;
}

interface ColInfo {
  dsId: string;
  alias: string;
  col: SchemaMeta;
  label: string;
  isMetric: boolean;
  agg: string;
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
    .select("id, name, overlap_mode, data_sources(id, table_name, file_name, schema_meta, created_at, ingestion_status)")
    .eq("workspace_id", ctx.clientId);

  if (!datasets?.length) {
    return NextResponse.json({ rows: [], columns: [], totalRows: 0 });
  }

  const datasetIds = datasets.map((ds) => ds.id);
  const { data: allLinks } = await admin
    .from("column_links")
    .select("*")
    .in("dataset_id", datasetIds);

  if (!allLinks?.length) {
    return NextResponse.json({ rows: [], columns: [], totalRows: 0 });
  }

  const { data: allColumnSettings } = await admin
    .from("column_settings")
    .select("dataset_id, column_name, aggregation")
    .in("dataset_id", datasetIds);

  const settingsByDataset = new Map<string, Map<string, string>>();
  for (const s of (allColumnSettings ?? []) as (ColumnSetting & { dataset_id: string })[]) {
    if (!s.aggregation) continue;
    let map = settingsByDataset.get(s.dataset_id);
    if (!map) {
      map = new Map();
      settingsByDataset.set(s.dataset_id, map);
    }
    map.set(s.column_name, s.aggregation.toUpperCase());
  }

  try {
    const sourceToDataset = new Map<string, string>();
    const datasetMap = new Map<string, {
      name: string;
      overlapMode: OverlapMode;
      sources: { tableName: string; createdAt: string }[];
      schema: SchemaMeta[];
    }>();

    for (const ds of datasets) {
      const sources = (ds.data_sources ?? []) as unknown as {
        id: string;
        table_name: string;
        schema_meta: SchemaMeta[];
        created_at: string;
        ingestion_status: string | null;
      }[];

      const validSources = sources.filter(
        (s) => !s.ingestion_status || s.ingestion_status === "ok" || s.ingestion_status === "healed"
      );

      if (!validSources.length) continue;

      const colMap = new Map<string, SchemaMeta>();
      const srcInfos: { tableName: string; createdAt: string }[] = [];
      for (const src of validSources) {
        srcInfos.push({ tableName: src.table_name, createdAt: src.created_at });
        for (const col of src.schema_meta ?? []) {
          if (!colMap.has(col.name)) colMap.set(col.name, col);
        }
        sourceToDataset.set(src.id, ds.id);
      }

      datasetMap.set(ds.id, {
        name: ds.name,
        overlapMode: (ds as Record<string, unknown>).overlap_mode as OverlapMode ?? "latest_file",
        sources: srcInfos,
        schema: Array.from(colMap.values()),
      });
    }

    const seenPairs = new Set<string>();
    const dsLinks: { dsAId: string; dsBId: string; colA: string; colB: string; linkType: string }[] = [];

    for (const l of allLinks) {
      const dsA = sourceToDataset.get(l.source_a_id ?? "");
      const dsB = sourceToDataset.get(l.source_b_id ?? "");
      if (!dsA || !dsB) continue;

      const key = [dsA, l.source_a_col ?? "", dsB, l.source_b_col ?? ""].sort().join("::");
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);

      dsLinks.push({ dsAId: dsA, dsBId: dsB, colA: l.source_a_col ?? "", colB: l.source_b_col ?? "", linkType: l.link_type ?? "inner" });
    }

    if (!dsLinks.length) {
      return NextResponse.json({ rows: [], columns: [], totalRows: 0 });
    }

    const excludedSet = new Set<string>();
    for (const l of allLinks) {
      const excl = (l.excluded_columns ?? []) as { source_id: string; column: string }[];
      for (const e of excl) {
        const dsId = sourceToDataset.get(e.source_id);
        if (dsId) excludedSet.add(`${dsId}::${e.column}`);
      }
    }

    const rightDimKeys = new Set<string>();
    for (const l of dsLinks) {
      const rightDs = datasetMap.get(l.dsBId);
      if (!rightDs) continue;
      const col = rightDs.schema.find((c) => c.name === l.colB);
      if (col && !NUMERIC_TYPES.has((col.type ?? "").toLowerCase())) {
        rightDimKeys.add(`${l.dsBId}::${l.colB}`);
      }
    }

    const involvedDatasets = new Set<string>();
    for (const l of dsLinks) {
      involvedDatasets.add(l.dsAId);
      involvedDatasets.add(l.dsBId);
    }

    const aliases = new Map<string, string>();
    let idx = 0;
    for (const dsId of involvedDatasets) {
      aliases.set(dsId, `t${idx++}`);
    }

    const datasetSubqueries = new Map<string, string>();

    for (const dsId of involvedDatasets) {
      const ds = datasetMap.get(dsId);
      if (!ds) continue;

      const aggSettings = settingsByDataset.get(dsId) ?? new Map<string, string>();

      const visibleCols = ds.schema.filter(
        (c) => c.name !== "id" && c.name !== "owner_id"
      );
      const visibleColNames = visibleCols.map((c) => c.name);

      const dimColNames = visibleCols
        .filter((c) => {
          const isNumeric = NUMERIC_TYPES.has((c.type ?? "").toLowerCase());
          const configuredAgg = aggSettings.get(c.name);
          return !configuredAgg && !isNumeric;
        })
        .map((c) => c.name);

      const unionSql = buildDatasetUnionSql({
        sources: ds.sources,
        columns: visibleColNames,
        dimColumns: dimColNames,
        overlapMode: ds.overlapMode ?? "latest_file",
      });

      datasetSubqueries.set(dsId, `(${unionSql})`);
    }

    const outputCols: ColInfo[] = [];
    const usedLabels = new Set<string>();

    for (const dsId of involvedDatasets) {
      const ds = datasetMap.get(dsId);
      if (!ds) continue;
      const alias = aliases.get(dsId)!;
      const dsLabel = ds.name.slice(0, 25);
      const aggSettings = settingsByDataset.get(dsId) ?? new Map<string, string>();

      for (const col of ds.schema) {
        if (col.name === "id" || col.name === "owner_id") continue;
        if (rightDimKeys.has(`${dsId}::${col.name}`)) continue;
        if (excludedSet.has(`${dsId}::${col.name}`)) continue;

        const isNumeric = NUMERIC_TYPES.has((col.type ?? "").toLowerCase());
        const configuredAgg = aggSettings.get(col.name);
        const isMetric = !!configuredAgg || isNumeric;
        const agg = configuredAgg ?? (isNumeric ? DEFAULT_AGG_FOR_NUMERIC : "");

        const displayName = col.original_name ?? col.name;
        let label = `${displayName} (${dsLabel})`;
        if (usedLabels.has(label)) {
          let suf = 2;
          while (usedLabels.has(`${label} ${suf}`)) suf++;
          label = `${label} ${suf}`;
        }
        usedLabels.add(label);

        outputCols.push({ dsId, alias, col, label, isMetric, agg });
      }
    }

    const innerSelectParts = outputCols.map(
      (c) => `${c.alias}."${c.col.name}" as "${c.label}"`
    );

    const firstDsId = dsLinks[0].dsAId;
    const firstSubquery = datasetSubqueries.get(firstDsId);
    if (!firstSubquery) {
      return NextResponse.json({ rows: [], columns: [], totalRows: 0 });
    }

    let fromClause = `${firstSubquery} ${aliases.get(firstDsId)}`;
    const joined = new Set([firstDsId]);

    for (const l of dsLinks) {
      const joinDsId = joined.has(l.dsAId) ? l.dsBId : l.dsAId;
      const existDsId = joined.has(l.dsAId) ? l.dsAId : l.dsBId;

      if (joined.has(joinDsId)) continue;

      const joinSubquery = datasetSubqueries.get(joinDsId);
      if (!joinSubquery) continue;

      const joinAlias = aliases.get(joinDsId)!;
      const existAlias = aliases.get(existDsId)!;

      const keyword =
        l.linkType === "left" ? "LEFT JOIN"
          : l.linkType === "right" ? "RIGHT JOIN"
            : l.linkType === "full_outer" ? "FULL OUTER JOIN"
              : "INNER JOIN";

      const fromCol = joined.has(l.dsAId) ? l.colA : l.colB;
      const toCol = joined.has(l.dsAId) ? l.colB : l.colA;

      fromClause += ` ${keyword} ${joinSubquery} ${joinAlias} ON ${existAlias}."${fromCol}" = ${joinAlias}."${toCol}"`;
      joined.add(joinDsId);
    }

    const innerSql = `SELECT ${innerSelectParts.join(", ")} FROM ${fromClause}`;

    const dimOutputCols = outputCols.filter((c) => !c.isMetric);
    const metricOutputCols = outputCols.filter((c) => c.isMetric);

    let finalSql: string;
    let countSql: string;

    if (dimOutputCols.length === 0) {
      const outerSelect = metricOutputCols.map(
        (c) => `${c.agg}("${c.label}") as "${c.label}"`
      );
      finalSql = `SELECT ${outerSelect.join(", ")} FROM (${innerSql}) _joined LIMIT 50`;
      countSql = `SELECT 1 as total`;
    } else {
      const outerSelect = [
        ...dimOutputCols.map((c) => `"${c.label}"`),
        ...metricOutputCols.map((c) => `${c.agg}("${c.label}") as "${c.label}"`),
      ];
      const groupByCols = dimOutputCols.map((c) => `"${c.label}"`);

      finalSql = `SELECT ${outerSelect.join(", ")} FROM (${innerSql}) _joined GROUP BY ${groupByCols.join(", ")} ORDER BY ${groupByCols[0]} LIMIT 50`;
      countSql = `SELECT count(*)::int as total FROM (SELECT 1 FROM (${innerSql}) _joined GROUP BY ${groupByCols.join(", ")}) _cnt`;
    }

    const rows = (await executeAdminQuery(finalSql)) as unknown as Record<string, unknown>[];

    const countResult = (await executeAdminQuery(countSql)) as unknown as { total: number }[] | null;
    const totalRows = Array.isArray(countResult) ? countResult[0]?.total ?? 0 : 0;

    return NextResponse.json({
      rows: rows ?? [],
      columns: outputCols.map((c) => c.label),
      totalRows,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("datalake preview error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
