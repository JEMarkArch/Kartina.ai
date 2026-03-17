"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight } from "lucide-react";

interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

interface PositionDelimiter {
  position: number;
  delimiter: string;
}

interface PatternPreviewProps {
  sampleValues: string[];
  delimiterMode: "global" | "position_specific";
  delimiter: string;
  positionDelimiters: PositionDelimiter[];
  expectedLevels: number;
  levelDefinitions: LevelDefinition[];
}

function splitWithPositionDelimiters(
  value: string,
  positionDelimiters: PositionDelimiter[]
): string[] {
  if (positionDelimiters.length === 0) return [value];

  const segments: string[] = [];
  let remaining = value;

  for (let i = 0; i < positionDelimiters.length; i++) {
    const delim = positionDelimiters[i].delimiter;
    const idx = remaining.indexOf(delim);
    if (idx === -1) {
      segments.push(remaining);
      remaining = "";
      break;
    }
    segments.push(remaining.slice(0, idx));
    remaining = remaining.slice(idx + delim.length);
  }

  if (remaining || segments.length <= positionDelimiters.length) {
    segments.push(remaining);
  }

  return segments;
}

export function PatternPreview({
  sampleValues,
  delimiterMode,
  delimiter,
  positionDelimiters,
  expectedLevels,
  levelDefinitions,
}: PatternPreviewProps) {
  const [expanded, setExpanded] = useState(true);

  const parsed = useMemo(() => {
    return sampleValues.slice(0, 15).map((value) => {
      const segments =
        delimiterMode === "position_specific" && positionDelimiters.length > 0
          ? splitWithPositionDelimiters(value, positionDelimiters)
          : value.split(delimiter);

      const wrongCount =
        expectedLevels > 0 && segments.length !== expectedLevels;

      const cells = segments.map((seg, idx) => {
        const trimmed = seg.trim();
        const def = levelDefinitions.find((d) => d.position === idx);

        let status: "valid" | "invalid" | "no_def" = "no_def";
        if (def) {
          if (def.mode === "free_text") {
            status = "valid";
          } else if (
            def.validValues.length > 0 &&
            def.validValues.includes(trimmed)
          ) {
            status = "valid";
          } else if (def.validValues.length > 0) {
            status = "invalid";
          }
        }

        return { text: trimmed, status, position: idx };
      });

      return { original: value, cells, wrongCount };
    });
  }, [
    sampleValues,
    delimiterMode,
    delimiter,
    positionDelimiters,
    expectedLevels,
    levelDefinitions,
  ]);

  const maxCols = Math.max(expectedLevels, ...parsed.map((r) => r.cells.length));

  const columnHeaders = Array.from({ length: maxCols }, (_, i) => {
    const def = levelDefinitions.find((d) => d.position === i);
    return def?.label ?? `Pos ${i + 1}`;
  });

  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-colors"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        Preview ({Math.min(sampleValues.length, 15)} sample values)
        {parsed.some((r) => r.wrongCount) && (
          <span className="ml-auto text-amber-600">
            level mismatches detected
          </span>
        )}
        {parsed.some((r) => r.cells.some((c) => c.status === "invalid")) && (
          <span className="ml-auto text-red-600">
            invalid values detected
          </span>
        )}
      </button>

      {expanded && (
        <div className="overflow-x-auto border-t">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-muted/30">
                <th className="px-2 py-1.5 text-left font-medium text-muted-foreground w-8">#</th>
                {columnHeaders.map((hdr, i) => (
                  <th key={i} className="px-2 py-1.5 text-left font-medium text-muted-foreground">
                    {hdr}
                  </th>
                ))}
                <th className="px-2 py-1.5 text-left font-medium text-muted-foreground w-12">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {parsed.map((row, i) => (
                <tr
                  key={i}
                  className={cn(
                    "border-t border-border/50",
                    row.wrongCount && "bg-amber-50/50 dark:bg-amber-950/20"
                  )}
                >
                  <td className="px-2 py-1 text-muted-foreground">{i + 1}</td>
                  {columnHeaders.map((_, colIdx) => {
                    const cell = row.cells[colIdx];
                    if (!cell) {
                      return (
                        <td key={colIdx} className="px-2 py-1 text-muted-foreground/40 italic">
                          —
                        </td>
                      );
                    }
                    return (
                      <td
                        key={colIdx}
                        className={cn(
                          "px-2 py-1 font-mono",
                          cell.status === "valid" && "text-foreground",
                          cell.status === "invalid" && "text-red-600 dark:text-red-400 bg-red-50/50 dark:bg-red-950/20",
                          cell.status === "no_def" && "text-muted-foreground"
                        )}
                      >
                        {cell.text || <span className="italic text-muted-foreground/40">(empty)</span>}
                      </td>
                    );
                  })}
                  <td className="px-2 py-1">
                    {row.wrongCount ? (
                      <span className="inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                        {row.cells.length}/{expectedLevels}
                      </span>
                    ) : row.cells.some((c) => c.status === "invalid") ? (
                      <span className="inline-flex rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:bg-red-900/50 dark:text-red-300">
                        err
                      </span>
                    ) : (
                      <span className="inline-flex rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700 dark:bg-green-900/50 dark:text-green-300">
                        ok
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
