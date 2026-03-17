import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/encryption";
import { getConnectorProvider } from "@/lib/connectors/registry";
import { parseFile } from "@/lib/parsers";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { validateIncomingSchema, type ColumnDef } from "@/lib/schema-validator";
import { sanitizeTableName, generateShortId } from "@/lib/utils";
import type { DecryptedCredentials } from "@/lib/connectors/types";

function parseSyncScheduleMs(schedule: string): number {
  const match = schedule.match(/^(\d+)(h|d)$/i);
  if (!match) return 24 * 3600_000;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  if (unit === "d") return value * 24 * 3600_000;
  return value * 3600_000;
}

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
      .eq("auto_sync", true);

    if (error) throw error;

    const now = new Date();

    const dueConnectors = (connectors || []).filter((c) => {
      if (!c.sync_schedule || !c.last_sync_at) return true;
      const lastSync = new Date(c.last_sync_at);
      const intervalMs = parseSyncScheduleMs(c.sync_schedule);
      const nextDue = new Date(lastSync.getTime() + intervalMs);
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

        const schemaMeta: ColumnDef[] = headers.map((h: string) => ({
          name: h,
          type: "text",
          original_name: h,
        }));

        if (connector.dataset_id) {
          const { data: existingSources } = await admin
            .from("data_sources")
            .select("schema_meta")
            .eq("dataset_id", connector.dataset_id)
            .not("schema_meta", "is", null)
            .order("created_at", { ascending: true })
            .limit(1);

          const referenceSchema: ColumnDef[] | null =
            existingSources && existingSources.length > 0
              ? (existingSources[0].schema_meta as ColumnDef[])
              : null;

          if (referenceSchema) {
            const validation = validateIncomingSchema(referenceSchema, schemaMeta);

            if (validation.status === "unhealable") {
              const storagePath = `datasets/${connector.dataset_id}/${generateShortId()}_${targetFile.name}`;
              await admin.storage
                .from("uploads")
                .upload(storagePath, fileBuffer, {
                  contentType: "application/octet-stream",
                });

              await admin.from("data_sources").insert({
                dataset_id: connector.dataset_id,
                owner_id: connector.owner_id,
                name: targetFile.name,
                table_name: null,
                file_url: storagePath,
                ingestion_status: "schema_mismatch",
                schema_meta: schemaMeta,
                schema_issues: validation.issues,
                row_count: rows.length,
                connector_id: connector.id,
              });

              await admin
                .from("data_connectors")
                .update({
                  auto_sync: false,
                  last_sync_at: now.toISOString(),
                  last_sync_status: "failed",
                  last_sync_error: validation.summary,
                })
                .eq("id", connector.id);

              await admin.from("connector_sync_logs").insert({
                connector_id: connector.id,
                owner_id: connector.owner_id,
                status: "failed",
                trigger_type: "scheduled",
                error_message: validation.summary,
                file_name: targetFile.name,
              });

              await admin.from("notifications").insert({
                owner_id: connector.owner_id,
                type: "connector_sync_error",
                title: "Connector paused — schema mismatch",
                body: `Auto-sync paused: ${validation.summary}`,
                metadata: {
                  connector_id: connector.id,
                  dataset_id: connector.dataset_id,
                  issues: validation.issues,
                },
              });

              results.push({
                connectorId: connector.id,
                status: "schema_mismatch",
                detail: validation.summary,
              });
              continue;
            }
          }

          const shortId = generateShortId();
          const sanitized = sanitizeTableName(targetFile.name.replace(/\.[^.]+$/, ""));
          const tableName = `ds_${shortId}_${sanitized}`;

          const colDefs = headers
            .map((h: string) => `"${h}" text`)
            .join(", ");
          await executeAdminSql(
            `CREATE TABLE "${tableName}" (id bigserial PRIMARY KEY, owner_id uuid, ${colDefs})`
          );

          await admin.rpc("apply_rls_to_dynamic_table", {
            table_name: tableName,
            user_id: connector.owner_id,
          });

          const batchSize = 500;
          for (let i = 0; i < rows.length; i += batchSize) {
            const batch = rows.slice(i, i + batchSize);
            const colNames = ["owner_id", ...headers.map((h: string) => `"${h}"`)].join(", ");
            const valueClauses = batch
              .map((row: unknown[]) => {
                const vals = row.map((v: unknown) => {
                  if (v === null || v === undefined) return "NULL";
                  if (typeof v === "number") return String(v);
                  return `'${String(v).replace(/'/g, "''")}'`;
                });
                return `('${connector.owner_id}', ${vals.join(", ")})`;
              })
              .join(",\n");

            await executeAdminSql(
              `INSERT INTO "${tableName}" (${colNames}) VALUES ${valueClauses}`
            );
          }

          await admin.from("data_sources").insert({
            dataset_id: connector.dataset_id,
            owner_id: connector.owner_id,
            name: targetFile.name,
            table_name: tableName,
            ingestion_status: "ready",
            schema_meta: schemaMeta,
            row_count: rows.length,
            connector_id: connector.id,
          });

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
            metadata: { connector_id: connector.id, dataset_id: connector.dataset_id },
          });

          results.push({
            connectorId: connector.id,
            status: "success",
            detail: `${rows.length} rows synced to ${tableName}`,
          });
        } else {
          const shortId = generateShortId();
          const sanitized = sanitizeTableName(targetFile.name.replace(/\.[^.]+$/, ""));
          const tableName = `ds_${shortId}_${sanitized}`;

          const colDefs = headers
            .map((h: string) => `"${h}" text`)
            .join(", ");
          await executeAdminSql(
            `CREATE TABLE "${tableName}" (id bigserial PRIMARY KEY, owner_id uuid, ${colDefs})`
          );

          await admin.rpc("apply_rls_to_dynamic_table", {
            table_name: tableName,
            user_id: connector.owner_id,
          });

          const batchSize = 500;
          for (let i = 0; i < rows.length; i += batchSize) {
            const batch = rows.slice(i, i + batchSize);
            const colNames = ["owner_id", ...headers.map((h: string) => `"${h}"`)].join(", ");
            const valueClauses = batch
              .map((row: unknown[]) => {
                const vals = row.map((v: unknown) => {
                  if (v === null || v === undefined) return "NULL";
                  if (typeof v === "number") return String(v);
                  return `'${String(v).replace(/'/g, "''")}'`;
                });
                return `('${connector.owner_id}', ${vals.join(", ")})`;
              })
              .join(",\n");

            await executeAdminSql(
              `INSERT INTO "${tableName}" (${colNames}) VALUES ${valueClauses}`
            );
          }

          await admin.from("data_sources").insert({
            owner_id: connector.owner_id,
            name: targetFile.name,
            table_name: tableName,
            ingestion_status: "ready",
            schema_meta: schemaMeta,
            row_count: rows.length,
            connector_id: connector.id,
          });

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
            detail: `${rows.length} rows synced to ${tableName}`,
          });
        }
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
