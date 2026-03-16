import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/encryption";
import { getConnectorProvider } from "@/lib/connectors/registry";
import { parseFile } from "@/lib/parsers";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { sanitizeTableName, generateShortId } from "@/lib/utils";
import type { DecryptedCredentials } from "@/lib/connectors/types";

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
      .eq("workspace_id", ctx.clientId)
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

    const tableName = sanitizeTableName(
      `connector_${connector.connector_type}_${generateShortId()}`
    );

    const colDefs = headers
      .map((h: string) => `"${h}" TEXT`)
      .join(", ");

    await executeAdminSql(
      `CREATE TABLE IF NOT EXISTS "${tableName}" (id SERIAL PRIMARY KEY, ${colDefs})`
    );

    const batchSize = 500;
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const colNames = headers
        .map((h: string) => `"${h}"`)
        .join(", ");
      const valueClauses = batch
        .map((row: unknown[]) => {
          const vals = row.map((v: unknown) => {
            if (v === null || v === undefined) return "NULL";
            if (typeof v === "number") return String(v);
            return `'${String(v).replace(/'/g, "''")}'`;
          });
          return `(${vals.join(", ")})`;
        })
        .join(",\n");

      await executeAdminSql(
        `INSERT INTO "${tableName}" (${colNames}) VALUES ${valueClauses}`
      );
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
