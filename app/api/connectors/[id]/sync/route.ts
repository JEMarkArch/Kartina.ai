import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const admin = createAdminClient();

  try {
    const { data: connector, error: fetchError } = await admin
      .from("connectors")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchError || !connector) {
      return NextResponse.json(
        { error: "Connector not found" },
        { status: 404 }
      );
    }

    await admin
      .from("connectors")
      .update({ status: "syncing", last_sync_started_at: new Date().toISOString() })
      .eq("id", id);

    const provider = getConnectorProvider(connector.type);
    if (!provider) {
      throw new Error(`Unknown connector type: ${connector.type}`);
    }

    const credentials: DecryptedCredentials = JSON.parse(
      decrypt(connector.credentials_encrypted)
    );

    const files = await provider.listFiles(
      connector.settings,
      credentials
    );

    if (files.length === 0) {
      throw new Error("No files found at the configured location");
    }

    const targetFile = files[0];
    const fileBuffer = await provider.downloadFile(
      connector.settings,
      credentials,
      targetFile.path
    );

    const parsed = await parseFile({ buffer: fileBuffer, name: targetFile.name });
    const { headers, rows } = parsed;

    const tableName = sanitizeTableName(
      `connector_${connector.name}_${generateShortId()}`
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
      .from("connectors")
      .update({
        status: "active",
        last_sync_at: new Date().toISOString(),
        last_sync_row_count: rows.length,
        table_name: tableName,
      })
      .eq("id", id);

    await admin.from("connector_sync_logs").insert({
      connector_id: id,
      status: "success",
      rows_synced: rows.length,
      file_name: targetFile.name,
      file_size: targetFile.size,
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
      .from("connectors")
      .update({ status: "error", last_sync_error: message })
      .eq("id", id);

    await admin.from("connector_sync_logs").insert({
      connector_id: id,
      status: "error",
      error_message: message,
    });

    return NextResponse.json(
      { error: "Sync failed", details: message },
      { status: 500 }
    );
  }
}
