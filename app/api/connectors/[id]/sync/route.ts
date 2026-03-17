import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/encryption";
import { getConnectorProvider } from "@/lib/connectors/registry";
import { parseFile } from "@/lib/parsers";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { sanitizeTableName, generateShortId } from "@/lib/utils";
import { validateIncomingSchema, type ColumnDef } from "@/lib/schema-validator";
import type { DecryptedCredentials } from "@/lib/connectors/types";
import type { Json } from "@/lib/supabase/database.types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "connectors");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const admin = createAdminClient();

  try {
    const { data: connector, error: fetchError } = await admin
      .from("data_connectors")
      .select("*")
      .eq("id", id)
      .eq("owner_id", ctx.user.id)
      .single();

    if (fetchError || !connector) {
      return NextResponse.json(
        { error: "Connector not found" },
        { status: 404 }
      );
    }

    await admin
      .from("data_connectors")
      .update({ last_sync_status: "in_progress" })
      .eq("id", id);

    const provider = getConnectorProvider(connector.connector_type);
    if (!provider) {
      throw new Error(`Unknown connector type: ${connector.connector_type}`);
    }

    const credentials: DecryptedCredentials = JSON.parse(
      decrypt(connector.credentials_enc!)
    );

    const files = await provider.listFiles(
      connector.config as Record<string, unknown>,
      credentials
    );

    if (files.length === 0) {
      throw new Error("No files found at the configured location");
    }

    const targetFile = files[0];
    const fileBuffer = await provider.downloadFile(
      connector.config as Record<string, unknown>,
      credentials,
      targetFile.path
    );

    const parsed = await parseFile({ buffer: fileBuffer, name: targetFile.name });
    const { headers, rows } = parsed;

    const safeHeaders = headers.map(
      (h: string, i: number) => sanitizeTableName(h) || `col_${i}`
    );

    const shortId = generateShortId();
    const sanitizedName = sanitizeTableName(targetFile.name.replace(/\.[^.]+$/, ""));
    const tableName = `ds_${shortId}_${sanitizedName}`;

    const schemaMeta: ColumnDef[] = safeHeaders.map((h: string, i: number) => ({
      name: h,
      type: "text",
      original_name: headers[i],
    }));

    if (connector.dataset_id) {
      const { data: existingSources } = await admin
        .from("data_sources")
        .select("schema_meta")
        .eq("dataset_id", connector.dataset_id)
        .limit(1);

      const existingSchema: ColumnDef[] | null =
        existingSources?.length
          ? (existingSources[0].schema_meta ?? []) as ColumnDef[]
          : null;

      if (existingSchema && existingSchema.length > 0) {
        const incomingCols: ColumnDef[] = schemaMeta;
        const schemaResult = validateIncomingSchema(existingSchema, incomingCols);

        if (schemaResult.status !== "ok") {
          const storagePath = `datasets/${connector.dataset_id}/${generateShortId()}_${targetFile.name}`;
          await admin.storage.from("uploads").upload(storagePath, fileBuffer, {
            contentType: "application/octet-stream",
          });

          await admin.from("data_sources").insert({
            dataset_id: connector.dataset_id,
            owner_id: connector.owner_id,
            file_name: targetFile.name,
            file_type: targetFile.name.split(".").pop()?.toLowerCase() ?? "",
            storage_path: storagePath,
            table_name: null,
            schema_meta: schemaMeta as unknown as Json,
            row_count: rows.length,
            ingestion_status: "schema_mismatch",
            schema_issues: schemaResult.issues as unknown as Json,
          });

          await admin
            .from("data_connectors")
            .update({
              last_sync_status: "success",
              last_sync_at: new Date().toISOString(),
            })
            .eq("id", id);

          await admin.from("connector_sync_logs").insert({
            connector_id: id,
            owner_id: connector.owner_id,
            trigger_type: "manual",
            status: "success",
            rows_processed: rows.length,
            file_name: targetFile.name,
            file_size_bytes: targetFile.size,
          });

          return NextResponse.json({
            success: true,
            rows_synced: 0,
            table_name: null,
            file: targetFile.name,
            ingestion_status: "schema_mismatch",
            schema_issues: schemaResult.issues,
            summary: schemaResult.summary,
          });
        }
      }

      await createTableAndInsertRows(admin, tableName, safeHeaders, headers, rows, connector.owner_id);

      await admin.from("data_sources").insert({
        dataset_id: connector.dataset_id,
        owner_id: connector.owner_id,
        file_name: targetFile.name,
        file_type: targetFile.name.split(".").pop()?.toLowerCase() ?? "",
        table_name: tableName,
        schema_meta: schemaMeta as unknown as Json,
        row_count: rows.length,
        ingestion_status: "ready",
      });
    } else {
      await createTableAndInsertRows(admin, tableName, safeHeaders, headers, rows, connector.owner_id);

      await admin.from("data_sources").insert({
        owner_id: connector.owner_id,
        file_name: targetFile.name,
        file_type: targetFile.name.split(".").pop()?.toLowerCase() ?? "",
        table_name: tableName,
        schema_meta: schemaMeta as unknown as Json,
        row_count: rows.length,
        ingestion_status: "ready",
      });
    }

    await admin
      .from("data_connectors")
      .update({
        last_sync_status: "success",
        last_sync_at: new Date().toISOString(),
      })
      .eq("id", id);

    await admin.from("connector_sync_logs").insert({
      connector_id: id,
      owner_id: connector.owner_id,
      trigger_type: "manual",
      status: "success",
      rows_processed: rows.length,
      file_name: targetFile.name,
      file_size_bytes: targetFile.size,
    });

    return NextResponse.json({
      success: true,
      rows_synced: rows.length,
      table_name: tableName,
      file: targetFile.name,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Sync failed";

    await admin
      .from("data_connectors")
      .update({ last_sync_status: "failed", last_sync_error: message })
      .eq("id", id);

    await admin.from("connector_sync_logs").insert({
      connector_id: id,
      owner_id: ctx.user.id,
      trigger_type: "manual",
      status: "error",
      error_message: message,
    });

    return NextResponse.json(
      { error: "Sync failed", details: message },
      { status: 500 }
    );
  }
}

async function createTableAndInsertRows(
  admin: ReturnType<typeof createAdminClient>,
  tableName: string,
  safeHeaders: string[],
  originalHeaders: string[],
  rows: unknown[][],
  ownerId: string
) {
  const colDefs = safeHeaders.map((h: string) => `"${h}" TEXT`).join(", ");

  await executeAdminSql(
    `CREATE TABLE "${tableName}" (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, ${colDefs})`
  );

  await admin.rpc("apply_rls_to_dynamic_table", {
    table_name: tableName,
    user_id: ownerId,
  });

  const quotedHeaders = safeHeaders.map((h: string) => `"${h}"`).join(", ");
  const batchSize = 500;

  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const valueClauses = batch
      .map((row: unknown[]) => {
        const vals = safeHeaders.map((_h: string, idx: number) => {
          const v = row[idx];
          if (v === null || v === undefined) return "NULL";
          if (typeof v === "number") return String(v);
          return `'${String(v).replace(/'/g, "''")}'`;
        });
        return `(gen_random_uuid(), '${ownerId}', ${vals.join(", ")})`;
      })
      .join(",\n");

    await executeAdminSql(
      `INSERT INTO "${tableName}" (id, owner_id, ${quotedHeaders}) VALUES ${valueClauses}`
    );
  }
}
