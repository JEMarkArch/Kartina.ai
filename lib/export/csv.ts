function escapeCsvValue(value: unknown): string {
  if (value == null) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCSV(columns: string[], rows: unknown[][]): string {
  const header = columns.map(escapeCsvValue).join(",");
  const body = rows
    .map((row) =>
      columns.map((_, i) => escapeCsvValue(row[i])).join(",")
    )
    .join("\n");
  return `${header}\n${body}`;
}

export function generateCSVBlob(columns: string[], rows: unknown[][]): Blob {
  const csv = generateCSV(columns, rows);
  return new Blob([csv], { type: "text/csv;charset=utf-8;" });
}
