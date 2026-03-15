import { executeAdminSql, executeAdminQuery } from "@/lib/sql/admin-query";

export async function createSampleTable(
  tableName: string,
  samplePercent: number
): Promise<string> {
  const safeName = tableName.replace(/[^a-zA-Z0-9_]/g, "");
  const sampleName = `${safeName}_sample_${Math.round(samplePercent)}`;
  const pct = Math.max(0.01, Math.min(100, samplePercent));

  await executeAdminSql(`DROP TABLE IF EXISTS "${sampleName}"`);
  await executeAdminSql(
    `CREATE TABLE "${sampleName}" AS SELECT * FROM "${safeName}" TABLESAMPLE SYSTEM (${pct})`
  );

  return sampleName;
}

export function shouldUseSample(
  _tableName: string,
  rowCount: number,
  threshold: number
): boolean {
  return rowCount > threshold;
}
