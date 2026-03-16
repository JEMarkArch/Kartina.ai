import { createAdminClient } from "@/lib/supabase/admin";

export interface PerformanceEntry {
  id: string;
  query_hash: string;
  dataset_id: string;
  duration_ms: number;
  row_count: number;
  created_at: string;
}

export async function logQueryPerformance(
  queryHash: string,
  datasetId: string,
  durationMs: number,
  rowCount: number
): Promise<void> {
  const admin = createAdminClient();

  await admin.from("query_performance_log").insert({
    query_hash: queryHash,
    dataset_id: datasetId,
    duration_ms: durationMs,
    row_count: rowCount,
  });
}

export async function getSlowQueries(
  datasetId: string,
  thresholdMs: number = 1000
): Promise<PerformanceEntry[]> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("query_performance_log")
    .select("*")
    .eq("dataset_id", datasetId)
    .gte("duration_ms", thresholdMs)
    .order("duration_ms", { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }

  return (data as unknown as PerformanceEntry[]) ?? [];
}
