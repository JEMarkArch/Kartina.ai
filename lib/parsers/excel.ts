import * as XLSX from "xlsx";

export async function parseExcel(
  file: File
): Promise<{ headers: string[]; rows: unknown[][] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const raw: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  if (raw.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = (raw[0] as unknown[]).map(String);
  const rows = raw.slice(1, 101);
  return { headers, rows };
}
