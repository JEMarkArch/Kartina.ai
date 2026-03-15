export async function parseJSON(
  file: File
): Promise<{ headers: string[]; rows: unknown[][] }> {
  const text = await file.text();
  let parsed = JSON.parse(text);

  if (!Array.isArray(parsed)) {
    parsed = [parsed];
  }

  if (parsed.length === 0) {
    return { headers: [], rows: [] };
  }

  const headersSet = new Set<string>();
  for (const obj of parsed) {
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        for (const subKey of Object.keys(val)) {
          headersSet.add(`${key}.${subKey}`);
        }
      } else {
        headersSet.add(key);
      }
    }
  }

  const headers = Array.from(headersSet);

  const rows = parsed.slice(0, 100).map((obj: Record<string, unknown>) =>
    headers.map((h) => {
      if (h.includes(".")) {
        const [parent, child] = h.split(".");
        const parentVal = obj[parent];
        if (parentVal !== null && typeof parentVal === "object" && !Array.isArray(parentVal)) {
          return (parentVal as Record<string, unknown>)[child] ?? null;
        }
        return null;
      }
      const val = obj[h];
      if (val !== null && typeof val === "object") {
        return JSON.stringify(val);
      }
      return val ?? null;
    })
  );

  return { headers, rows };
}
