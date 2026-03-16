import { createAdminClient } from "@/lib/supabase/admin";
import { createHash } from "crypto";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface CachedResult {
  id: string;
  query_hash: string;
  dataset_id: string;
  result: JsonValue;
  data_version: number;
  created_at: string;
  expires_at: string;
}

export function normalizeQuery(sql: string): string {
  const keywords = [
    "SELECT", "FROM", "WHERE", "JOIN", "LEFT", "RIGHT", "INNER", "OUTER",
    "FULL", "ON", "AND", "OR", "NOT", "IN", "IS", "NULL", "AS", "ORDER",
    "BY", "GROUP", "HAVING", "LIMIT", "OFFSET", "INSERT", "UPDATE", "DELETE",
    "SET", "VALUES", "INTO", "CREATE", "ALTER", "DROP", "TABLE", "INDEX",
    "DISTINCT", "COUNT", "SUM", "AVG", "MIN", "MAX", "BETWEEN", "LIKE",
    "CASE", "WHEN", "THEN", "ELSE", "END", "CAST", "COALESCE", "EXTRACT",
    "ASC", "DESC", "UNION", "ALL", "EXISTS", "WITH",
  ];

  let normalized = sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  normalized = normalized.replace(/\s+/g, " ").trim();

  for (const kw of keywords) {
    const regex = new RegExp(`\\b${kw}\\b`, "gi");
    normalized = normalized.replace(regex, kw);
  }

  return normalized;
}

export function hashQuery(
  normalizedSql: string,
  datasetId: string,
  filterParams: Record<string, unknown> | null
): string {
  const h = createHash("sha256");
  h.update(normalizedSql);
  h.update("\0");
  h.update(datasetId);
  h.update("\0");
  if (filterParams) h.update(JSON.stringify(filterParams));
  return h.digest("hex");
}

export async function getCachedResult(
  queryHash: string,
  datasetId: string,
  dataVersion: number
): Promise<CachedResult | null> {
  const admin = createAdminClient();

  const { data } = await admin
    .from("query_cache")
    .select("*")
    .eq("query_hash", queryHash)
    .eq("dataset_id", datasetId)
    .eq("data_version", dataVersion)
    .gt("expires_at", new Date().toISOString())
    .single();

  return (data as unknown as CachedResult | null) ?? null;
}

export async function cacheResult(
  queryHash: string,
  datasetId: string,
  result: JsonValue,
  dataVersion: number,
  ttlSeconds: number = 3600
): Promise<void> {
  const admin = createAdminClient();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  await admin.from("query_cache").upsert(
    {
      query_hash: queryHash,
      dataset_id: datasetId,
      result,
      data_version: dataVersion,
      expires_at: expiresAt,
      created_at: new Date().toISOString(),
    },
    { onConflict: "query_hash,dataset_id" }
  );
}

export async function invalidateCache(datasetId: string): Promise<void> {
  const admin = createAdminClient();

  await admin.from("query_cache").delete().eq("dataset_id", datasetId);
}
