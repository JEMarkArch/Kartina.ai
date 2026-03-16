import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";

const NUMERIC_TYPES = new Set([
  "integer", "int", "int4", "int8", "bigint", "smallint",
  "numeric", "decimal", "real", "float", "float4", "float8",
  "double precision", "double", "number", "money",
]);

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

  // Fetch all datasets with their sources first (column_links is scoped by dataset_id, not workspace_id)
  const { data: datasets } = await admin
    .from("datasets")
    .select("id, name, data_sources(id, table_name, file_name, schema_meta)")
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

  try {
    // Build dataset info map and sourceId → datasetId mapping
    const sourceToDataset = new Map<string, string>();
    const datasetMap = new Map<string, {
      name: string;
      firstTableName: string;
      schema: SchemaMeta[];
    }>();

    for (const ds of datasets) {
      const sources = (ds.data_sources ?? []) as unknown as {
        id: string;
        table_name: string;
        schema_meta: SchemaMeta[];
      }[];

      if (!sources.length) continue;

      const colMap = new Map<string, SchemaMeta>();
      for (const src of sources) {
        for (const col of src.schema_meta ?? []) {
          if (!colMap.has(col.name)) colMap.set(col.name, col);
        }
        sourceToDataset.set(src.id, ds.id);
      }

      datasetMap.set(ds.id, {
        name: ds.name,
        firstTableName: sources[0].table_name,
        schema: Array.from(colMap.values()),
      });
    }

    // Dedupe links to dataset level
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

    // Collect excluded columns from all links, mapped to dataset level
    const excludedSet = new Set<string>();
    for (const l of allLinks) {
      const excl = (l.excluded_columns ?? []) as { source_id: string; column: string }[];
      for (const e of excl) {
        const dsId = sourceToDataset.get(e.source_id);
        if (dsId) excludedSet.add(`${dsId}::${e.column}`);
      }
    }

    // Build right-side dimension join keys for dedup
    const rightDimKeys = new Set<string>();
    for (const l of dsLinks) {
      const rightDs = datasetMap.get(l.dsBId);
      if (!rightDs) continue;
      const col = rightDs.schema.find((c) => c.name === l.colB);
      if (col && !NUMERIC_TYPES.has((col.type ?? "").toLowerCase())) {
        rightDimKeys.add(`${l.dsBId}::${l.colB}`);
      }
    }

    // Use one table per dataset (the first source's table) as representative
    const aliases = new Map<string, string>();
    let idx = 0;
    const involvedDatasets = new Set<string>();
    for (const l of dsLinks) {
      involvedDatasets.add(l.dsAId);
      involvedDatasets.add(l.dsBId);
    }
    for (const dsId of involvedDatasets) {
      aliases.set(dsId, `t${idx++}`);
    }

    // Build SELECT columns labeled by dataset name
    const selectCols: { sql: string; label: string }[] = [];
    const usedLabels = new Set<string>();

    for (const dsId of involvedDatasets) {
      const ds = datasetMap.get(dsId);
      if (!ds) continue;
      const alias = aliases.get(dsId)!;
      const dsLabel = ds.name.slice(0, 25);

      for (const col of ds.schema) {
        if (col.name === "id" || col.name === "owner_id") continue;
        if (rightDimKeys.has(`${dsId}::${col.name}`)) continue;
        if (excludedSet.has(`${dsId}::${col.name}`)) continue;

        const displayName = col.original_name ?? col.name;
        let label = `${displayName} (${dsLabel})`;
        if (usedLabels.has(label)) {
          let suf = 2;
          while (usedLabels.has(`${label} ${suf}`)) suf++;
          label = `${label} ${suf}`;
        }
        usedLabels.add(label);
        selectCols.push({ sql: `${alias}."${col.name}" as "${label}"`, label });
      }
    }

    // Build FROM clause
    const firstDsId = dsLinks[0].dsAId;
    const firstDs = datasetMap.get(firstDsId);
    if (!firstDs) {
      return NextResponse.json({ rows: [], columns: [], totalRows: 0 });
    }

    let fromClause = `"${firstDs.firstTableName}" ${aliases.get(firstDsId)}`;
    const joined = new Set([firstDsId]);

    for (const l of dsLinks) {
      const joinDsId = joined.has(l.dsAId) ? l.dsBId : l.dsAId;
      const existDsId = joined.has(l.dsAId) ? l.dsAId : l.dsBId;

      if (joined.has(joinDsId)) continue;

      const joinDs = datasetMap.get(joinDsId);
      if (!joinDs) continue;

      const joinAlias = aliases.get(joinDsId)!;
      const existAlias = aliases.get(existDsId)!;

      const keyword =
        l.linkType === "left" ? "LEFT JOIN"
          : l.linkType === "right" ? "RIGHT JOIN"
            : l.linkType === "full_outer" ? "FULL OUTER JOIN"
              : "INNER JOIN";

      const fromCol = joined.has(l.dsAId) ? l.colA : l.colB;
      const toCol = joined.has(l.dsAId) ? l.colB : l.colA;

      fromClause += ` ${keyword} "${joinDs.firstTableName}" ${joinAlias} ON ${existAlias}."${fromCol}" = ${joinAlias}."${toCol}"`;
      joined.add(joinDsId);
    }

    const sql = `SELECT ${selectCols.map((c) => c.sql).join(", ")} FROM ${fromClause} LIMIT 50`;
    const rows = (await executeAdminQuery(sql)) as unknown as Record<string, unknown>[];

    const countSql = `SELECT count(*)::int as total FROM ${fromClause}`;
    const countResult = (await executeAdminQuery(countSql)) as unknown as { total: number }[] | null;
    const totalRows = Array.isArray(countResult) ? countResult[0]?.total ?? 0 : 0;

    return NextResponse.json({
      rows: rows ?? [],
      columns: selectCols.map((c) => c.label),
      totalRows,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("datalake preview error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
