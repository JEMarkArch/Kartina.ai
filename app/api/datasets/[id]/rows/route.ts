import { NextRequest, NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery, executeAdminSql } from "@/lib/sql/admin-query";
import {
  buildDatasetUnionSql,
  type OverlapMode,
} from "@/lib/sql/build-dataset-union";

interface SchemaMeta {
  name: string;
  original_name?: string;
  type: string;
}

const NUMERIC_TYPES = new Set([
  "integer", "int", "int4", "int8", "bigint", "smallint",
  "numeric", "decimal", "real", "float", "float4", "float8",
  "double precision", "double", "number", "money",
]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.read");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const url = new URL(request.url);
  const sourceId = url.searchParams.get("sourceId");
  const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1"));
  const pageSize = Math.min(
    200,
    Math.max(10, parseInt(url.searchParams.get("pageSize") ?? "50"))
  );
  const search = url.searchParams.get("search") ?? "";

  try {
    const admin = createAdminClient();

    const { data: dataset } = await admin
      .from("datasets")
      .select("id, overlap_mode")
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!dataset) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const overlapMode: OverlapMode =
      (dataset as Record<string, unknown>).overlap_mode === "keep_all"
        ? "keep_all"
        : "latest_file";

    const query = admin
      .from("data_sources")
      .select("id, table_name, schema_meta, created_at")
      .eq("dataset_id", id)
      .or("ingestion_status.eq.ok,ingestion_status.eq.healed,ingestion_status.is.null");

    if (sourceId) {
      query.eq("id", sourceId);
    }

    const { data: sources, error: srcError } = await query;

    if (srcError) {
      console.error("rows: source lookup error:", srcError.message);
      return NextResponse.json({ error: srcError.message }, { status: 500 });
    }

    if (!sources?.length) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    const colMap = new Map<string, SchemaMeta>();
    for (const src of sources) {
      for (const col of (src.schema_meta as unknown as SchemaMeta[]) ?? []) {
        if (!colMap.has(col.name)) colMap.set(col.name, col);
      }
    }
    const unifiedCols = Array.from(colMap.values());
    const offset = (page - 1) * pageSize;

    const dimColumns = unifiedCols
      .filter(
        (c) =>
          c.name !== "id" &&
          c.name !== "owner_id" &&
          !NUMERIC_TYPES.has((c.type ?? "").toLowerCase())
      )
      .map((c) => c.name);

    if (sources.length === 1) {
      const source = sources[0];
      const colList = unifiedCols.map((c) => `"${c.name}"`).join(", ");
      const selectCols = colList
        ? `${colList}, ctid::text as _row_ctid`
        : `*, ctid::text as _row_ctid`;

      let whereClause = "";
      if (search.trim()) {
        const escaped = search.trim().replace(/'/g, "''");
        const conditions = unifiedCols.map(
          (c) => `"${c.name}"::text ILIKE '%${escaped}%'`
        );
        if (conditions.length > 0) {
          whereClause = `WHERE ${conditions.join(" OR ")}`;
        }
      }

      const countSql = `SELECT count(*)::int as total FROM "${source.table_name}" ${whereClause}`;
      const countResult = (await executeAdminQuery(countSql)) as unknown as { total: number }[] | null;
      const totalRows = Array.isArray(countResult) ? countResult[0]?.total ?? 0 : 0;

      const dataSql = `SELECT ${selectCols} FROM "${source.table_name}" ${whereClause} ORDER BY ctid LIMIT ${pageSize} OFFSET ${offset}`;
      let rows: Record<string, unknown>[];
      try {
        const result = await executeAdminQuery(dataSql) as unknown as Record<string, unknown>[];
        rows = Array.isArray(result) ? result : [];
      } catch (queryErr) {
        console.error("rows: data query failed:", queryErr);
        rows = [];
      }

      return NextResponse.json({
        rows,
        totalRows,
        page,
        pageSize,
        totalPages: Math.ceil(totalRows / pageSize),
        sourceId: source.id,
        tableName: source.table_name!,
        columns: unifiedCols,
      });
    }

    const colNames = unifiedCols.map((c) => c.name);

    const validSources: { tableName: string; createdAt: string }[] = [];
    for (const src of sources) {
      try {
        await executeAdminQuery(`SELECT 1 FROM "${src.table_name!}" LIMIT 0`);
        validSources.push({
          tableName: src.table_name!,
          createdAt: src.created_at ?? new Date(0).toISOString(),
        });
      } catch {
        // Table was dropped — skip it
      }
    }

    if (validSources.length === 0) {
      return NextResponse.json({
        rows: [],
        totalRows: 0,
        page,
        pageSize,
        totalPages: 0,
        columns: unifiedCols,
        multiSource: true,
      });
    }

    const unionSql = buildDatasetUnionSql({
      sources: validSources,
      columns: colNames,
      dimColumns,
      overlapMode,
      includeCtid: true,
      includeSourceTable: true,
    });

    let whereClause = "";
    if (search.trim()) {
      const escaped = search.trim().replace(/'/g, "''");
      const conditions = colNames.map(
        (cn) => `"${cn}"::text ILIKE '%${escaped}%'`
      );
      if (conditions.length > 0) {
        whereClause = `WHERE ${conditions.join(" OR ")}`;
      }
    }

    const countSql = `SELECT count(*)::int as total FROM (${unionSql}) _combined ${whereClause}`;
    const countResult = (await executeAdminQuery(countSql)) as unknown as { total: number }[] | null;
    const totalRows = Array.isArray(countResult) ? countResult[0]?.total ?? 0 : 0;

    const dataSql = `SELECT * FROM (${unionSql}) _combined ${whereClause} ORDER BY _source_table, _row_ctid LIMIT ${pageSize} OFFSET ${offset}`;
    let rows: Record<string, unknown>[];
    try {
      const result = await executeAdminQuery(dataSql) as unknown as Record<string, unknown>[];
      rows = Array.isArray(result) ? result : [];
    } catch (queryErr) {
      console.error("rows: combined query failed:", queryErr);
      rows = [];
    }

    return NextResponse.json({
      rows,
      totalRows,
      page,
      pageSize,
      totalPages: Math.ceil(totalRows / pageSize),
      columns: unifiedCols,
      multiSource: true,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("rows fetch error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.write");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const { sourceId, sourceTable, rowCtid, column, value } = body as {
      sourceId?: string;
      sourceTable?: string;
      rowCtid: string;
      column: string;
      value: string | number | boolean | null;
    };

    if (!rowCtid || !column) {
      return NextResponse.json(
        { error: "Missing rowCtid or column" },
        { status: 400 }
      );
    }

    if (!/^\(\d+,\d+\)$/.test(rowCtid)) {
      return NextResponse.json(
        { error: "Invalid rowCtid format" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: sources } = await admin
      .from("data_sources")
      .select("id, table_name, schema_meta")
      .eq("dataset_id", id);

    let tableName: string | undefined;

    if (sourceTable) {
      const matched = sources?.find((s) => s.table_name === sourceTable);
      if (!matched) {
        return NextResponse.json({ error: "Invalid source table" }, { status: 403 });
      }
      tableName = matched.table_name ?? undefined;
    } else if (sourceId) {
      const matched = sources?.find((s) => s.id === sourceId);
      tableName = matched?.table_name ?? undefined;
    }

    if (!tableName) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    const validSource = sources?.find((s) => s.table_name === tableName);
    const validColumns = ((validSource?.schema_meta as unknown as SchemaMeta[]) ?? []).map((c) => c.name);
    if (!validColumns.includes(column)) {
      return NextResponse.json({ error: "Invalid column name" }, { status: 400 });
    }

    const escapedValue =
      value === null
        ? "NULL"
        : typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : `'${String(value).replace(/'/g, "''")}'`;

    const sql = `UPDATE "${tableName}" SET "${column}" = ${escapedValue} WHERE ctid = '${rowCtid}'::tid`;
    await executeAdminSql(sql);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("cell update error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
