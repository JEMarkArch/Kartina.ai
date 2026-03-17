import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { sanitizeTableName, generateShortId } from "@/lib/utils";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { XMLParser } from "fast-xml-parser";
import type { Json } from "@/lib/supabase/database.types";
import { validateIncomingSchema, type ColumnDef } from "@/lib/schema-validator";

const PG_TYPE_MAP: Record<string, string> = {
  string: "text",
  number: "numeric",
  date: "timestamptz",
  boolean: "boolean",
};

function inferColumnType(values: unknown[]): string {
  const nonNull = values.filter((v) => v != null && v !== "");
  if (nonNull.length === 0) return "text";

  if (
    nonNull.every(
      (v) => typeof v === "boolean" || v === "true" || v === "false"
    )
  ) {
    return "boolean";
  }

  if (nonNull.every((v) => !isNaN(Number(v)) && v !== "")) {
    return "numeric";
  }

  const datePattern = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
  if (nonNull.every((v) => datePattern.test(String(v)))) {
    return "timestamptz";
  }

  return "text";
}

function findRepeatedElement(obj: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(obj)) return obj as Record<string, unknown>[];
  if (typeof obj !== "object" || obj === null) return null;

  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (Array.isArray(record[key]) && (record[key] as unknown[]).length > 0) {
      return record[key] as Record<string, unknown>[];
    }
  }

  for (const key of Object.keys(record)) {
    const found = findRepeatedElement(record[key]);
    if (found) return found;
  }

  return null;
}

function parseBufferToRows(
  buffer: Buffer,
  fileType: string
): { headers: string[]; rows: unknown[][] } {
  const text = buffer.toString("utf-8");

  switch (fileType) {
    case "csv":
    case "tsv": {
      const result = Papa.parse(text, {
        header: false,
        skipEmptyLines: true,
      });
      const raw = result.data as string[][];
      if (raw.length === 0) return { headers: [], rows: [] };
      return { headers: raw[0], rows: raw.slice(1) };
    }

    case "xlsx":
    case "xls": {
      const workbook = XLSX.read(buffer, { type: "buffer" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
      if (raw.length === 0) return { headers: [], rows: [] };
      return { headers: raw[0].map(String), rows: raw.slice(1) };
    }

    case "json": {
      let parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) parsed = [parsed];
      if (parsed.length === 0) return { headers: [], rows: [] };

      const headersSet = new Set<string>();
      for (const obj of parsed) {
        for (const key of Object.keys(obj)) {
          const val = obj[key];
          if (
            val !== null &&
            typeof val === "object" &&
            !Array.isArray(val)
          ) {
            for (const subKey of Object.keys(val)) {
              headersSet.add(`${key}.${subKey}`);
            }
          } else {
            headersSet.add(key);
          }
        }
      }

      const headers = Array.from(headersSet);
      const rows = parsed.map((obj: Record<string, unknown>) =>
        headers.map((h) => {
          if (h.includes(".")) {
            const [parent, child] = h.split(".");
            const nested = obj[parent];
            if (nested !== null && typeof nested === "object") {
              return (nested as Record<string, unknown>)[child] ?? null;
            }
            return null;
          }
          const val = obj[h];
          if (val !== null && typeof val === "object") {
            return JSON.stringify(val);
          }
          return val ?? null;
        })
      );

      return { headers, rows };
    }

    case "xml": {
      const parser = new XMLParser({ ignoreAttributes: false });
      const result = parser.parse(text);
      const items = findRepeatedElement(result);
      if (!items || items.length === 0) return { headers: [], rows: [] };

      const headersSet = new Set<string>();
      for (const item of items) {
        if (typeof item === "object" && item !== null) {
          for (const key of Object.keys(item)) {
            headersSet.add(key);
          }
        }
      }

      const headers = Array.from(headersSet);
      const rows = items.map((item: Record<string, unknown>) =>
        headers.map((h) => {
          const val = item?.[h];
          if (val !== null && typeof val === "object") {
            return JSON.stringify(val);
          }
          return val ?? null;
        })
      );

      return { headers, rows };
    }

    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
}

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

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.write");
  } catch (err) {
    return handleClientError(err);
  }
  const user = ctx.user;

  const formData = await request.formData();
  const files = formData.getAll("files") as File[];
  const datasetName = formData.get("datasetName") as string;
  const existingDatasetId = formData.get("existingDatasetId") as string | null;
  const columnTypesRaw = formData.get("columnTypes") as string | null;
  let columnTypes: Record<string, string> = {};
  if (columnTypesRaw) {
    try {
      columnTypes = JSON.parse(columnTypesRaw);
    } catch {
      return NextResponse.json(
        { error: "Invalid columnTypes JSON" },
        { status: 400 }
      );
    }
  }

  if (!files.length) {
    return NextResponse.json({ error: "No files provided" }, { status: 400 });
  }

  if (!existingDatasetId && !datasetName?.trim()) {
    return NextResponse.json(
      { error: "Missing dataset name" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  let dataset: { id: string; name: string };

  if (existingDatasetId) {
    const { data: existing } = await admin
      .from("datasets")
      .select("id, name")
      .eq("id", existingDatasetId)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    }
    dataset = existing;
  } else {
    const { data: created, error: datasetError } = await admin
      .from("datasets")
      .insert({ owner_id: user.id, name: datasetName.trim(), workspace_id: ctx.clientId })
      .select()
      .single();

    if (datasetError || !created) {
      return NextResponse.json({ error: datasetError?.message ?? "Failed to create dataset" }, { status: 500 });
    }
    dataset = created;
  }

  let existingSchema: ColumnDef[] | null = null;
  if (existingDatasetId) {
    const { data: existingSources } = await admin
      .from("data_sources")
      .select("schema_meta")
      .eq("dataset_id", existingDatasetId)
      .limit(1);

    if (existingSources?.length) {
      existingSchema = (existingSources[0].schema_meta ?? []) as ColumnDef[];
    }
  }

  const sources: Array<{
    id: string;
    fileName: string;
    tableName: string | null;
    rowCount: number;
    columnCount: number;
    schemaIssues?: unknown[];
    ingestionStatus?: string;
  }> = [];
  const warnings: string[] = [];

  for (const file of files) {
    const fileType = file.name.split(".").pop()?.toLowerCase() ?? "";
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const shortId = generateShortId();
    const sanitizedName = sanitizeTableName(file.name.replace(/\.[^.]+$/, ""));
    const tableName = `ds_${shortId}_${sanitizedName}`;

    let headers: string[];
    let rows: unknown[][];

    try {
      ({ headers, rows } = parseBufferToRows(buffer, fileType));
    } catch (err: unknown) {
      warnings.push(`Failed to parse ${file.name}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    if (headers.length === 0) {
      warnings.push(`${file.name}: no data found`);
      continue;
    }

    let safeHeaders = headers.map(
      (h, i) => sanitizeTableName(h) || `col_${i}`
    );

    const resolvedTypes: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      const clientType = columnTypes[headers[i]];
      if (clientType && PG_TYPE_MAP[clientType]) {
        resolvedTypes[safeHeaders[i]] = PG_TYPE_MAP[clientType];
      } else {
        const colValues = rows.map((r) => r[i]);
        resolvedTypes[safeHeaders[i]] = inferColumnType(colValues);
      }
    }

    // ── Schema validation when adding to existing dataset ──
    if (existingSchema && existingSchema.length > 0) {
      const incomingCols: ColumnDef[] = safeHeaders.map((h, i) => ({
        name: h,
        type: resolvedTypes[h],
        original_name: headers[i],
      }));

      const schemaResult = validateIncomingSchema(existingSchema, incomingCols);

      if (schemaResult.status !== "ok") {
        // Upload the raw file so it can be downloaded/healed later
        const storagePath = `${user.id}/${dataset.id}/${file.name}`;
        await admin.storage.from("datasets").upload(storagePath, buffer, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });

        const schemaMeta = headers.map((h, idx) => {
          const colValues = rows.map((r) => r[idx]);
          const nonNull = colValues.filter((v) => v != null && v !== "");
          const unique = new Set(nonNull.map(String));
          const sorted = [...nonNull].sort();
          return {
            name: safeHeaders[idx],
            original_name: h,
            type: resolvedTypes[safeHeaders[idx]],
            distinct_count: unique.size,
            min: sorted[0] ?? null,
            max: sorted[sorted.length - 1] ?? null,
            sample_values: [...unique].slice(0, 5),
          };
        });

        const { data: source, error: sourceError } = await admin
          .from("data_sources")
          .insert({
            dataset_id: dataset.id,
            owner_id: user.id,
            file_name: file.name,
            file_type: fileType,
            storage_path: storagePath,
            table_name: null,
            schema_meta: schemaMeta as unknown as Json,
            row_count: rows.length,
            ingestion_status: "schema_mismatch",
            schema_issues: schemaResult.issues as unknown as Json,
          })
          .select()
          .single();

        if (sourceError) {
          warnings.push(`Record creation failed for ${file.name}: ${sourceError.message}`);
        } else {
          sources.push({
            id: source.id,
            fileName: file.name,
            tableName: null,
            rowCount: rows.length,
            columnCount: headers.length,
            schemaIssues: schemaResult.issues,
            ingestionStatus: "schema_mismatch",
          });
        }
        warnings.push(`${file.name}: ${schemaResult.summary}`);
        continue;
      }
    }

    const columnDefs = safeHeaders.map(
      (h) => `"${h}" ${resolvedTypes[h]}`
    );

    const createSql = [
      `CREATE TABLE "${tableName}" (`,
      `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
      `  owner_id uuid NOT NULL,`,
      `  ${columnDefs.join(",\n  ")}`,
      `)`,
    ].join("\n");

    try {
      await executeAdminSql(createSql);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`CREATE TABLE failed for ${file.name}:`, msg);
      warnings.push(`Failed to create table for ${file.name}: ${msg}`);
      continue;
    }

    try {
      await admin.rpc("apply_rls_to_dynamic_table", {
        table_name: tableName,
        user_id: user.id,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`RLS setup failed for ${file.name}:`, msg);
      warnings.push(`RLS setup failed for ${file.name}: ${msg}`);
    }

    const BATCH_SIZE = 500;
    const quotedHeaders = safeHeaders.map((h) => `"${h}"`).join(", ");
    let insertedRows = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const valueRows = batch
        .filter((row) => row.length > 0 || safeHeaders.length === 0)
        .map((row) => {
          const vals = safeHeaders.map((h, idx) =>
            escapeSqlValue(row[idx], resolvedTypes[h])
          );
          return `(gen_random_uuid(), '${user.id}', ${vals.join(", ")})`;
        });

      if (valueRows.length === 0) continue;

      const insertSql = `INSERT INTO "${tableName}" (id, owner_id, ${quotedHeaders}) VALUES\n${valueRows.join(",\n")}`;

      try {
        await executeAdminSql(insertSql);
        insertedRows += valueRows.length;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Insert batch failed for ${file.name} rows ${i}–${i + batch.length}:`, msg);
        warnings.push(
          `Insert batch failed for ${file.name} (rows ${i + 1}–${i + batch.length}): ${msg}`
        );
      }
    }

    if (insertedRows === 0 && rows.length > 0) {
      warnings.push(`No data was inserted for ${file.name} — check that the execute_sql RPC function exists in your Supabase database`);
    }

    const storagePath = `${user.id}/${dataset.id}/${file.name}`;
    await admin.storage.from("datasets").upload(storagePath, buffer, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });

    const schemaMeta = headers.map((h, idx) => {
      const colValues = rows.map((r) => r[idx]);
      const nonNull = colValues.filter((v) => v != null && v !== "");
      const unique = new Set(nonNull.map(String));
      const sorted = [...nonNull].sort();

      return {
        name: safeHeaders[idx],
        original_name: h,
        type: resolvedTypes[safeHeaders[idx]],
        distinct_count: unique.size,
        min: sorted[0] ?? null,
        max: sorted[sorted.length - 1] ?? null,
        sample_values: [...unique].slice(0, 5),
      };
    });

    const { data: source, error: sourceError } = await admin
      .from("data_sources")
      .insert({
        dataset_id: dataset.id,
        owner_id: user.id,
        file_name: file.name,
        file_type: fileType,
        storage_path: storagePath,
        table_name: tableName,
        schema_meta: schemaMeta as unknown as Json,
        row_count: rows.length,
      })
      .select()
      .single();

    if (sourceError) {
      warnings.push(
        `Record creation failed for ${file.name}: ${sourceError.message}`
      );
      continue;
    }

    sources.push({
      id: source.id,
      fileName: file.name,
      tableName,
      rowCount: rows.length,
      columnCount: headers.length,
    });
  }

  return NextResponse.json({
    datasetId: dataset.id,
    datasetName: dataset.name,
    sources,
    warnings,
  });
}
