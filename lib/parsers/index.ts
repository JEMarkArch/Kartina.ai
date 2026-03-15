import { parseCSV } from "./csv";
import { parseExcel } from "./excel";
import { parseJSON } from "./json";
import { parseXML } from "./xml";

export { parseCSV, parseExcel, parseJSON, parseXML };

type FileInput = File | { buffer: Buffer; name: string };

const EXT_MAP: Record<string, (file: File) => Promise<{ headers: string[]; rows: unknown[][] }>> = {
  csv: parseCSV,
  tsv: parseCSV,
  xlsx: parseExcel,
  xls: parseExcel,
  json: parseJSON,
  xml: parseXML,
};

function toFile(input: FileInput, fileName?: string): File {
  if (input instanceof File) return input;
  const name = fileName || input.name;
  return new File([new Uint8Array(input.buffer)], name);
}

export async function parseFile(
  input: FileInput,
  fileName?: string
): Promise<{ headers: string[]; rows: unknown[][] }> {
  const name = fileName || (input instanceof File ? input.name : input.name);
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const parser = EXT_MAP[ext];

  if (!parser) {
    throw new Error(`Unsupported file type: .${ext}`);
  }

  const file = toFile(input, fileName);
  return parser(file);
}
