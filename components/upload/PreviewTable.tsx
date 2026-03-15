"use client";

import { Select } from "@/components/ui/select";

const COLUMN_TYPES = ["string", "number", "date", "boolean"];

interface PreviewTableProps {
  headers: string[];
  rows: unknown[][];
  columnTypes: Record<string, string>;
  onColumnTypeChange: (col: string, type: string) => void;
}

export default function PreviewTable({
  headers,
  rows,
  columnTypes,
  onColumnTypeChange,
}: PreviewTableProps) {
  const displayRows = rows.slice(0, 20);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              {headers.map((header) => (
                <th key={header} className="px-3 py-2 text-left font-medium">
                  <div className="space-y-1">
                    <span className="block truncate">{header}</span>
                    <Select
                      value={columnTypes[header] ?? "string"}
                      onChange={(e) =>
                        onColumnTypeChange(header, e.target.value)
                      }
                      className="h-7 w-24 text-xs"
                    >
                      {COLUMN_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, i) => (
              <tr
                key={i}
                className={i % 2 === 0 ? "bg-background" : "bg-muted/30"}
              >
                {headers.map((header, j) => (
                  <td key={j} className="max-w-[200px] truncate px-3 py-1.5">
                    {row[j] != null ? String(row[j]) : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Showing {displayRows.length} of {rows.length} rows
      </p>
    </div>
  );
}
