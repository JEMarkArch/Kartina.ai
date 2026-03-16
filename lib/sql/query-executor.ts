import { executeAdminQuery } from "@/lib/sql/admin-query";

const DEFAULT_MAX_ROWS = 2000;

export async function executeQuery(
  sql: string,
  _userId: string,
  maxRows: number = DEFAULT_MAX_ROWS
): Promise<{ columns: string[]; rows: unknown[][]; rowCount: number }> {
  let cleanSql = sql.trim().replace(/;+$/, "");

  if (!/\bLIMIT\b/i.test(cleanSql)) {
    cleanSql = `${cleanSql} LIMIT ${maxRows}`;
  }

  try {
    const data = await executeAdminQuery(cleanSql);
    const resultRows = data as unknown as Record<string, unknown>[];

    if (!Array.isArray(resultRows) || resultRows.length === 0) {
      return { columns: [], rows: [], rowCount: 0 };
    }

    const columns = Object.keys(resultRows[0]);
    const rows = resultRows.map((row: Record<string, unknown>) =>
      columns.map((col) => row[col])
    );

    return { columns, rows, rowCount: rows.length };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Query execution failed";
    throw new Error(message);
  }
}
