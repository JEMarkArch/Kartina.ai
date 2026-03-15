import { XMLParser } from "fast-xml-parser";

export async function parseXML(
  file: File
): Promise<{ headers: string[]; rows: unknown[][] }> {
  const text = await file.text();
  const parser = new XMLParser({ ignoreAttributes: false });
  const result = parser.parse(text);

  const repeatedItems = findRepeatedElement(result);
  if (!repeatedItems || repeatedItems.length === 0) {
    return { headers: [], rows: [] };
  }

  const headersSet = new Set<string>();
  for (const item of repeatedItems) {
    if (typeof item === "object" && item !== null) {
      for (const key of Object.keys(item as Record<string, unknown>)) {
        headersSet.add(key);
      }
    }
  }

  const headers = Array.from(headersSet);
  const rows = repeatedItems.slice(0, 100).map((item: unknown) =>
    headers.map((h) => {
      const record = item as Record<string, unknown> | null;
      const val = record?.[h];
      if (val !== null && typeof val === "object") {
        return JSON.stringify(val);
      }
      return val ?? null;
    })
  );

  return { headers, rows };
}

function findRepeatedElement(obj: unknown): unknown[] | null {
  if (Array.isArray(obj)) return obj;
  if (typeof obj !== "object" || obj === null) return null;

  const record = obj as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (Array.isArray(record[key]) && (record[key] as unknown[]).length > 0) {
      return record[key] as unknown[];
    }
  }

  for (const key of Object.keys(record)) {
    const found = findRepeatedElement(record[key]);
    if (found) return found;
  }

  return null;
}
