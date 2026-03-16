import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";

export async function POST(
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

  await params;

  try {
    const body = await request.json();
    const {
      wires,
      excludedColumns,
    }: {
      wires: {
        fromSourceId: string;
        fromCol: string;
        toSourceId: string;
        toCol: string;
        joinType: string;
      }[];
      excludedColumns?: { source_id: string; column: string }[];
    } = body;

    if (!wires?.length) {
      return NextResponse.json(
        { error: "No joins provided" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const allSourceIds = new Set<string>();
    for (const w of wires) {
      allSourceIds.add(w.fromSourceId);
      allSourceIds.add(w.toSourceId);
    }

    const { data: sources } = await admin
      .from("data_sources")
      .select("id, table_name, file_name, schema_meta")
      .in("id", Array.from(allSourceIds));

    if (!sources?.length) {
      return NextResponse.json(
        { error: "Sources not found" },
        { status: 404 }
      );
    }

    const sourceMap = new Map(sources.map((s) => [s.id, s]));
    const excludedSet = new Set(
      (excludedColumns ?? []).map((e) => `${e.source_id}::${e.column}`)
    );

    const aliases = new Map<string, string>();
    let aliasIdx = 0;
    for (const sid of allSourceIds) {
      aliases.set(sid, `t${aliasIdx}`);
      aliasIdx++;
    }

    // Build set of right-side dimension join keys to suppress (text/date columns
    // used in the ON clause — their values are identical by definition of the join).
    // Numeric columns are kept from both sides since they're likely metrics.
    const NUMERIC_TYPES = new Set([
      "integer", "int", "int4", "int8", "bigint", "smallint",
      "numeric", "decimal", "real", "float", "float4", "float8",
      "double precision", "double", "number", "money",
    ]);

    const rightDimJoinKeys = new Set<string>();
    for (const w of wires) {
      const rightSrc = sourceMap.get(w.toSourceId);
      if (!rightSrc) continue;
      const rightSchema = (rightSrc.schema_meta ?? []) as { name: string; type: string }[];
      const rightCol = rightSchema.find((c) => c.name === w.toCol);
      if (!rightCol) continue;
      const isNumeric = NUMERIC_TYPES.has((rightCol.type ?? "").toLowerCase());
      // Only suppress non-numeric (dimension) columns — and only if the left-side
      // counterpart is not excluded (otherwise we'd lose the column entirely)
      if (!isNumeric && !excludedSet.has(`${w.fromSourceId}::${w.fromCol}`)) {
        rightDimJoinKeys.add(`${w.toSourceId}::${w.toCol}`);
      }
    }

    const selectCols: { sql: string; label: string }[] = [];
    const usedLabels = new Set<string>();

    for (const [sid, src] of sourceMap) {
      const alias = aliases.get(sid)!;
      const fileName = ((src.file_name ?? src.table_name) ?? "")
        .replace(/\.[^.]+$/, "")
        .slice(0, 20);
      const schema = (src.schema_meta ?? []) as unknown as {
        name: string;
        original_name: string;
        type: string;
      }[];

      for (const col of schema) {
        if (
          excludedSet.has(`${sid}::${col.name}`) ||
          col.name === "id" ||
          col.name === "owner_id"
        )
          continue;

        // Skip right-side dimension join keys (text/date) — left side already has them
        if (rightDimJoinKeys.has(`${sid}::${col.name}`)) continue;

        const displayName = col.original_name ?? col.name;

        // Create a unique label: "colName (fileName)" — deduplicate if needed
        let label = `${displayName} (${fileName})`;
        if (usedLabels.has(label)) {
          let suffix = 2;
          while (usedLabels.has(`${label} ${suffix}`)) suffix++;
          label = `${label} ${suffix}`;
        }
        usedLabels.add(label);

        selectCols.push({
          sql: `${alias}."${col.name}" as "${label}"`,
          label,
        });
      }
    }

    const firstSourceId = wires[0].fromSourceId;
    const firstSrc = sourceMap.get(firstSourceId);
    if (!firstSrc) {
      return NextResponse.json({ error: "Source not found" }, { status: 404 });
    }

    let fromClause = `"${firstSrc.table_name}" ${aliases.get(firstSourceId)}`;
    const joined = new Set<string>([firstSourceId]);

    for (const w of wires) {
      const joinSrc =
        joined.has(w.fromSourceId) ? w.toSourceId : w.fromSourceId;
      const existingSrc =
        joined.has(w.fromSourceId) ? w.fromSourceId : w.toSourceId;

      if (joined.has(joinSrc)) continue;

      const joinTable = sourceMap.get(joinSrc);
      if (!joinTable) continue;

      const joinAlias = aliases.get(joinSrc)!;
      const existingAlias = aliases.get(existingSrc)!;

      const joinKeyword =
        w.joinType === "left"
          ? "LEFT JOIN"
          : w.joinType === "right"
            ? "RIGHT JOIN"
            : w.joinType === "full_outer"
              ? "FULL OUTER JOIN"
              : "INNER JOIN";

      const fromCol =
        joined.has(w.fromSourceId) ? w.fromCol : w.toCol;
      const toCol =
        joined.has(w.fromSourceId) ? w.toCol : w.fromCol;

      fromClause += ` ${joinKeyword} "${joinTable.table_name}" ${joinAlias} ON ${existingAlias}."${fromCol}" = ${joinAlias}."${toCol}"`;
      joined.add(joinSrc);
    }

    const sqlSelect = selectCols.map((c) => c.sql).join(", ");
    const sql = `SELECT ${sqlSelect} FROM ${fromClause} LIMIT 20`;

    const rows = (await executeAdminQuery(sql)) as unknown as Record<string, unknown>[];

    const countSql = `SELECT count(*)::int as total FROM ${fromClause}`;
    const countResult = (await executeAdminQuery(countSql)) as unknown as
      | { total: number }[]
      | null;
    const totalRows = Array.isArray(countResult)
      ? countResult[0]?.total ?? 0
      : 0;

    const columns = selectCols.map((c) => c.label);

    return NextResponse.json({ rows: rows ?? [], totalRows, columns });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("join-preview error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
