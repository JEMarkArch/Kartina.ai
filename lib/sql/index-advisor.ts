import { executeAdminQuery, executeAdminSql } from "@/lib/sql/admin-query";

interface QueryPlanNode {
  "Node Type"?: string;
  "Actual Rows"?: number;
  "Relation Name"?: string;
  "Filter"?: string;
  "Sort Method"?: string;
  Plans?: QueryPlanNode[];
  [key: string]: unknown;
}

interface PerformanceResult {
  plan: QueryPlanNode | null;
  suggestions: string[];
}

export async function analyzeQueryPerformance(
  sql: string
): Promise<PerformanceResult> {
  const explainSql = `EXPLAIN (ANALYZE true, FORMAT JSON) ${sql}`;
  const result = await executeAdminQuery(explainSql);

  const resultRows = result as unknown as Record<string, unknown>[];
  const rawPlan = Array.isArray(resultRows)
    ? (resultRows[0]?.["QUERY PLAN"] as QueryPlanNode[] | undefined)?.[0]
    : (result as unknown as QueryPlanNode);
  const plan: QueryPlanNode | null = rawPlan ?? null;
  const suggestions: string[] = [];

  function walkPlan(node: QueryPlanNode | null | undefined) {
    if (!node) return;

    if (node["Node Type"] === "Seq Scan" && (node["Actual Rows"] ?? 0) > 10000) {
      const table = node["Relation Name"];
      const filter = node["Filter"] ?? "";
      suggestions.push(
        `Sequential scan on "${table}" returned ${node["Actual Rows"]} rows. ` +
          `Consider adding an index.${filter ? ` Filter: ${filter}` : ""}`
      );
    }

    if (node["Node Type"] === "Sort" && node["Sort Method"]?.includes("external")) {
      suggestions.push(
        `External sort detected — query uses disk for sorting. Consider adding an index on the ORDER BY columns.`
      );
    }

    if (node.Plans) {
      for (const child of node.Plans) {
        walkPlan(child);
      }
    }
  }

  walkPlan((plan as QueryPlanNode & { Plan?: QueryPlanNode })?.Plan ?? plan);

  if (suggestions.length === 0) {
    suggestions.push("No obvious optimizations detected.");
  }

  return { plan, suggestions };
}

export async function createIndex(
  tableName: string,
  columnName: string
): Promise<void> {
  const safeTable = tableName.replace(/[^a-zA-Z0-9_]/g, "");
  const safeCol = columnName.replace(/[^a-zA-Z0-9_]/g, "");
  const indexName = `idx_${safeTable}_${safeCol}`;

  await executeAdminSql(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${indexName}" ON "${safeTable}" ("${safeCol}")`
  );
}
