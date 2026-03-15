import Papa from "papaparse";

export function parseCSV(
  file: File
): Promise<{ headers: string[]; rows: unknown[][] }> {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: false,
      skipEmptyLines: true,
      encoding: "UTF-8",
      complete(results) {
        const raw = results.data as string[][];
        if (raw.length === 0) {
          resolve({ headers: [], rows: [] });
          return;
        }
        const headers = raw[0];
        const rows = raw.slice(1, 101);
        resolve({ headers, rows });
      },
      error(err: Error) {
        reject(err);
      },
    });
  });
}
