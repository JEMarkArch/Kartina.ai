import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/encryption";
import { getConnectorProvider } from "@/lib/connectors/registry";
import { parseFile } from "@/lib/parsers";
import { executeAdminSql } from "@/lib/sql/admin-query";
import type { DecryptedCredentials } from "@/lib/connectors/types";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const results: Array<{
    connectorId: string;
    status: string;
    detail: string;
  }> = [];

  try {
    const { data: connectors, error } = await admin
      .from("data_connectors")
      .select("*")
      .eq("auto_sync", true)
      .eq("last_sync_status", "success")
      .not("file_pattern", "is", null);

    if (error) throw error;

    const now = new Date();

    const dueConnectors = (connectors || []).filter((c) => {
      if (!c.sync_schedule || !c.last_sync_at) return true;
      const lastSync = new Date(c.last_sync_at);
      const intervalHours = parseInt(c.sync_schedule) || 24;
      const nextDue = new Date(
        lastSync.getTime() + intervalHours * 3600000
      );
      return nextDue <= now;
    });

    for (const connector of dueConnectors) {
      try {
        const provider = getConnectorProvider(connector.connector_type);
        if (!provider) {
          results.push({
            connectorId: connector.id,
            status: "error",
            detail: `Unknown type: ${connector.connector_type}`,
          });
          continue;
        }

        const credentials: DecryptedCredentials = JSON.parse(
          decrypt(connector.credentials_enc!)
        );

        const files = await provider.listFiles(
          connector.config as Record<string, unknown>,
          credentials
        );

        if (files.length === 0) {
          results.push({
            connectorId: connector.id,
            status: "skipped",
            detail: "No files found",
          });
          continue;
        }

        const targetFile = files[0];
        const fileBuffer = await provider.downloadFile(
          connector.config as Record<string, unknown>,
          credentials,
          targetFile.path
        );

        const parsed = await parseFile({ buffer: fileBuffer, name: targetFile.name });
        const { headers, rows } = parsed;

        const { data: linkedSource } = await admin
          .from("data_sources")
          .select("table_name")
          .eq("id", connector.data_source_id!)
          .single();

        if (linkedSource?.table_name) {
          await executeAdminSql(
            `TRUNCATE TABLE "${linkedSource.table_name}"`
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
              `INSERT INTO "${linkedSource.table_name}" (${colNames}) VALUES ${valueClauses}`
            );
          }
        }

        await admin
          .from("data_connectors")
          .update({
            last_sync_at: now.toISOString(),
            last_sync_status: "success",
          })
          .eq("id", connector.id);

        await admin.from("connector_sync_logs").insert({
          connector_id: connector.id,
          owner_id: connector.owner_id,
          status: "success",
          trigger_type: "scheduled",
          rows_processed: rows.length,
          file_name: targetFile.name,
        });

        await admin.from("notifications").insert({
          owner_id: connector.owner_id,
          type: "connector_sync",
          title: "Connector synced successfully",
          body: `Connector synced ${rows.length} rows.`,
          metadata: { connector_id: connector.id },
        });

        results.push({
          connectorId: connector.id,
          status: "success",
          detail: `${rows.length} rows synced`,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Sync failed";

        await admin
          .from("data_connectors")
          .update({ last_sync_status: "failed", last_sync_error: message })
          .eq("id", connector.id);

        await admin.from("connector_sync_logs").insert({
          connector_id: connector.id,
          owner_id: connector.owner_id,
          status: "failed",
          trigger_type: "scheduled",
          error_message: message,
        });

        await admin.from("notifications").insert({
          owner_id: connector.owner_id,
          type: "connector_sync_error",
          title: "Connector sync failed",
          body: `Connector sync failed: ${message}`,
          metadata: { connector_id: connector.id },
        });

        results.push({
          connectorId: connector.id,
          status: "error",
          detail: message,
        });
      }
    }

    return NextResponse.json({
      total_connectors: connectors?.length || 0,
      due_connectors: dueConnectors.length,
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Connector sync cron failed", details: message },
      { status: 500 }
    );
  }
}
