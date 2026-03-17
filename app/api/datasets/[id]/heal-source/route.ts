import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { parseFile } from "@/lib/parsers";
import { sanitizeTableName, generateShortId } from "@/lib/utils";
import Anthropic from "@anthropic-ai/sdk";
import type { Json } from "@/lib/supabase/database.types";

const PG_TYPE_MAP: Record<string, string> = {
  string: "text",
  number: "numeric",
  date: "timestamptz",
  boolean: "boolean",
};

type Transformation =
  | { action: "drop"; column: string }
  | { action: "fill_zero"; column: string }
  | { action: "fill_null"; column: string }
  | { action: "rename"; from: string; to: string }
  | { action: "cast"; column: string; toType: string };

type HealResult =
  | { healable: true; transformations: Transformation[]; explanation: string }
  | { healable: false; explanation: string };

function escapeSqlValue(value: unknown, pgType: string): string {
  if (value === null || value === undefined || value === "") return "NULL";
  if (pgType === "boolean") {
    return value === true || value === "true" ? "TRUE" : "FALSE";
  }
  if (pgType === "numeric") {
    const num = Number(value);
    return isNaN(num) ? "NULL" : String(num);
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

function inferColumnType(values: unknown[]): string {
  const nonNull = values.filter((v) => v != null && v !== "");
  if (nonNull.length === 0) return "text";

  if (
    nonNull.every(
      (v) => typeof v === "boolean" || v === "true" || v === "false"
    )
  )
    return "boolean";

  if (nonNull.every((v) => !isNaN(Number(v)) && v !== "")) return "numeric";

  const datePattern = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
  if (nonNull.every((v) => datePattern.test(String(v)))) return "timestamptz";

  return "text";
}

function applyTransformations(
  headers: string[],
  rows: unknown[][],
  transformations: Transformation[],
  expectedSchema: { name: string; type: string }[]
): { headers: string[]; rows: unknown[][] } {
  let currentHeaders = [...headers];
  let currentRows = rows.map((r) => [...r]);

  for (const t of transformations) {
    switch (t.action) {
      case "drop": {
        const idx = currentHeaders.indexOf(t.column);
        if (idx !== -1) {
          currentHeaders.splice(idx, 1);
          for (const row of currentRows) {
            row.splice(idx, 1);
          }
        }
        break;
      }
      case "rename": {
        const idx = currentHeaders.indexOf(t.from);
        if (idx !== -1) {
          currentHeaders[idx] = t.to;
        }
        break;
      }
      case "fill_zero": {
        if (!currentHeaders.includes(t.column)) {
          currentHeaders.push(t.column);
          for (const row of currentRows) {
            row.push(0);
          }
        }
        break;
      }
      case "fill_null": {
        if (!currentHeaders.includes(t.column)) {
          currentHeaders.push(t.column);
          for (const row of currentRows) {
            row.push(null);
          }
        }
        break;
      }
      case "cast": {
        const idx = currentHeaders.indexOf(t.column);
        if (idx !== -1) {
          for (const row of currentRows) {
            const val = row[idx];
            if (val === null || val === undefined) continue;
            if (t.toType === "numeric") {
              const num = Number(val);
              row[idx] = isNaN(num) ? null : num;
            } else if (t.toType === "boolean") {
              row[idx] =
                val === "true" || val === "1" || val === true ? true : false;
            } else if (t.toType === "timestamptz") {
              row[idx] = String(val);
            } else {
              row[idx] = String(val);
            }
          }
        }
        break;
      }
    }
  }

  const schemaMap = new Map(expectedSchema.map((c) => [c.name, c.type]));
  const finalHeaders: string[] = [];
  const colIndices: number[] = [];

  for (const col of expectedSchema) {
    const idx = currentHeaders.indexOf(col.name);
    finalHeaders.push(col.name);
    colIndices.push(idx);
  }

  const finalRows = currentRows.map((row) =>
    colIndices.map((idx) => (idx === -1 ? null : row[idx]))
  );

  return { headers: finalHeaders, rows: finalRows };
}

async function callClaudeForHealing(
  fileHeaders: string[],
  fileSampleRows: unknown[][],
  expectedSchema: { name: string; type: string }[]
): Promise<HealResult> {
  const anthropic = new Anthropic();

  const prompt = `You are a data schema healer. A file was uploaded to a dataset but its columns don't match the expected schema.

EXPECTED SCHEMA (the columns and types the dataset requires):
${JSON.stringify(expectedSchema, null, 2)}

FILE HEADERS (columns found in the uploaded file):
${JSON.stringify(fileHeaders)}

SAMPLE ROWS (first few rows from the file):
${JSON.stringify(fileSampleRows.slice(0, 5))}

Analyze the mismatch and determine if the file can be healed to match the expected schema.

You may propose these transformations:
- {"action":"drop","column":"<col>"} — drop a column from the file that isn't in the expected schema
- {"action":"fill_zero","column":"<col>"} — add a missing numeric column filled with 0
- {"action":"fill_null","column":"<col>"} — add a missing column filled with NULL
- {"action":"rename","from":"<old>","to":"<new>"} — rename a file column to match an expected column
- {"action":"cast","column":"<col>","toType":"<numeric|boolean|timestamptz|text>"} — cast a column to a different type

Rules:
- The result MUST produce exactly the columns in the expected schema, no more, no less.
- Prefer renaming over dropping+filling when a file column clearly corresponds to an expected column (e.g. similar name, same data).
- Only mark as unhealable if the data is fundamentally incompatible (e.g. completely different domain, most expected columns have no plausible match in the file).
- Be conservative: if unsure about a rename, prefer drop+fill instead.

Respond with ONLY valid JSON, no markdown fences, no extra text. Use one of these formats:

If healable:
{"healable":true,"transformations":[...],"explanation":"brief description of what was done"}

If not healable:
{"healable":false,"explanation":"brief reason why the file cannot be healed"}`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  });

  const text =
    message.content[0].type === "text" ? message.content[0].text : "";

  const cleaned = text
    .replace(/```json\s*/g, "")
    .replace(/```\s*/g, "")
    .trim();

  return JSON.parse(cleaned) as HealResult;
}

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
  const user = ctx.user;
  const { id: datasetId } = await params;

  try {
    const body = await request.json();
    const { sourceId, action } = body as {
      sourceId: string;
      action: "heal" | "reject";
    };

    if (!sourceId || !action) {
      return NextResponse.json(
        { error: "Missing sourceId or action" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: source, error: sourceError } = await admin
      .from("data_sources")
      .select("*")
      .eq("id", sourceId)
      .eq("dataset_id", datasetId)
      .single();

    if (sourceError || !source) {
      return NextResponse.json(
        { error: "Source not found" },
        { status: 404 }
      );
    }

    if (source.ingestion_status !== "schema_mismatch") {
      return NextResponse.json(
        { error: "Source is not in schema_mismatch status" },
        { status: 400 }
      );
    }

    if (action === "reject") {
      await admin
        .from("data_sources")
        .update({
          ingestion_status: "rejected",
          schema_issues: {
            reason: "Manually rejected by user",
          } as unknown as Json,
        })
        .eq("id", sourceId);

      return NextResponse.json({ success: true, status: "rejected" });
    }

    const { data: goodSources } = await admin
      .from("data_sources")
      .select("schema_meta")
      .eq("dataset_id", datasetId)
      .eq("ingestion_status", "ok")
      .order("created_at", { ascending: true })
      .limit(1);

    const goodSource = goodSources?.[0];
    if (!goodSource?.schema_meta) {
      return NextResponse.json(
        { error: "No established schema found for this dataset" },
        { status: 400 }
      );
    }

    type SchemaCol = {
      name: string;
      original_name: string;
      type: string;
    };
    const expectedSchema = (goodSource.schema_meta as unknown as SchemaCol[]).map(
      (c) => ({ name: c.name, type: c.type })
    );

    if (!source.storage_path) {
      return NextResponse.json(
        { error: "Source has no storage path" },
        { status: 400 }
      );
    }

    const { data: fileData, error: downloadError } = await admin.storage
      .from("datasets")
      .download(source.storage_path);

    if (downloadError || !fileData) {
      return NextResponse.json(
        { error: "Failed to download source file" },
        { status: 500 }
      );
    }

    const buffer = Buffer.from(await fileData.arrayBuffer());
    const fileName = source.file_name ?? "file.csv";
    const parsed = await parseFile({ buffer, name: fileName });
    let { headers, rows } = parsed;

    const safeHeaders = headers.map(
      (h, i) => sanitizeTableName(h) || `col_${i}`
    );

    const healResult = await callClaudeForHealing(
      safeHeaders,
      rows.slice(0, 20),
      expectedSchema
    );

    if (!healResult.healable) {
      await admin
        .from("data_sources")
        .update({
          ingestion_status: "rejected",
          schema_issues: {
            reason: healResult.explanation,
            ai_verdict: "unhealable",
          } as unknown as Json,
        })
        .eq("id", sourceId);

      return NextResponse.json({
        success: true,
        status: "rejected",
        explanation: healResult.explanation,
      });
    }

    const transformed = applyTransformations(
      safeHeaders,
      rows,
      healResult.transformations,
      expectedSchema
    );

    const resolvedTypes: Record<string, string> = {};
    for (const col of expectedSchema) {
      resolvedTypes[col.name] = col.type;
    }

    const shortId = generateShortId();
    const sanitizedName = sanitizeTableName(
      fileName.replace(/\.[^.]+$/, "")
    );
    const tableName = `ds_${shortId}_${sanitizedName}`;

    const columnDefs = transformed.headers.map(
      (h) => `"${h}" ${resolvedTypes[h] ?? "text"}`
    );

    const createSql = [
      `CREATE TABLE "${tableName}" (`,
      `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
      `  owner_id uuid NOT NULL,`,
      `  ${columnDefs.join(",\n  ")}`,
      `)`,
    ].join("\n");

    await executeAdminSql(createSql);

    await admin.rpc("apply_rls_to_dynamic_table", {
      table_name: tableName,
      user_id: user.id,
    });

    const BATCH_SIZE = 500;
    const quotedHeaders = transformed.headers
      .map((h) => `"${h}"`)
      .join(", ");
    let insertedRows = 0;

    for (let i = 0; i < transformed.rows.length; i += BATCH_SIZE) {
      const batch = transformed.rows.slice(i, i + BATCH_SIZE);
      const valueRows = batch
        .filter((row) => row.length > 0)
        .map((row) => {
          const vals = transformed.headers.map((h, idx) =>
            escapeSqlValue(row[idx], resolvedTypes[h] ?? "text")
          );
          return `(gen_random_uuid(), '${user.id}', ${vals.join(", ")})`;
        });

      if (valueRows.length === 0) continue;

      const insertSql = `INSERT INTO "${tableName}" (id, owner_id, ${quotedHeaders}) VALUES\n${valueRows.join(",\n")}`;
      await executeAdminSql(insertSql);
      insertedRows += valueRows.length;
    }

    const schemaMeta = transformed.headers.map((h, idx) => {
      const colValues = transformed.rows.map((r) => r[idx]);
      const nonNull = colValues.filter((v) => v != null && v !== "");
      const unique = new Set(nonNull.map(String));
      const sorted = [...nonNull].sort();

      return {
        name: h,
        original_name: h,
        type: resolvedTypes[h] ?? "text",
        distinct_count: unique.size,
        min: sorted[0] ?? null,
        max: sorted[sorted.length - 1] ?? null,
        sample_values: [...unique].slice(0, 5),
      };
    });

    await admin
      .from("data_sources")
      .update({
        ingestion_status: "healed",
        table_name: tableName,
        row_count: insertedRows,
        schema_meta: schemaMeta as unknown as Json,
        schema_issues: {
          healed: true,
          transformations: healResult.transformations,
          explanation: healResult.explanation,
        } as unknown as Json,
      })
      .eq("id", sourceId);

    return NextResponse.json({
      success: true,
      status: "healed",
      tableName,
      rowCount: insertedRows,
      transformations: healResult.transformations,
      explanation: healResult.explanation,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Heal failed", details: message },
      { status: 500 }
    );
  }
}
