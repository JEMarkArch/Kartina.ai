import { executeAdminQuery } from "@/lib/sql/admin-query";

const MAX_ROWS = 10000;

export async function executeQuery(
  sql: string,
  _userId: string
): Promise<{ columns: string[]; rows: unknown[][]; rowCount: number }> {
  let cleanSql = sql.trim().replace(/;+$/, "");

  if (!/\bLIMIT\b/i.test(cleanSql)) {
    cleanSql = `${cleanSql} LIMIT ${MAX_ROWS}`;
  }

  try {
    const result = await executeAdminQuery(cleanSql);

    if (!Array.isArray(result) || result.length === 0) {
      return { columns: [], rows: [], rowCount: 0 };
    }

    const columns = Object.keys(result[0]);
    const rows = result.map((row: Record<string, unknown>) =>
      columns.map((col) => row[col])
    );

    return { columns, rows, rowCount: rows.length };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Query execution failed";
    throw new Error(message);
  }
}
