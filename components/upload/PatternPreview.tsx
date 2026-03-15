"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";

interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

interface PatternPreviewProps {
  sampleValues: string[];
  delimiter: string;
  expectedLevels: number;
  levelDefinitions: LevelDefinition[];
}

export function PatternPreview({
  sampleValues,
  delimiter,
  expectedLevels,
  levelDefinitions,
}: PatternPreviewProps) {
  const parsed = useMemo(() => {
    return sampleValues.slice(0, 10).map((value) => {
      const segments = value.split(delimiter);
      const wrongCount = expectedLevels > 0 && segments.length !== expectedLevels;

      const pills = segments.map((seg, idx) => {
        const trimmed = seg.trim();
        const def = levelDefinitions[idx];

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

      return { original: value, pills, wrongCount };
    });
  }, [sampleValues, delimiter, expectedLevels, levelDefinitions]);

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">
        Preview (first {Math.min(sampleValues.length, 10)} values)
      </p>
      <div className="space-y-1.5">
        {parsed.map((row, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1">
            {row.pills.map((pill, j) => (
              <span
                key={j}
                className={cn(
                  "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                  row.wrongCount &&
                    "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100",
                  !row.wrongCount &&
                    pill.status === "valid" &&
                    "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100",
                  !row.wrongCount &&
                    pill.status === "invalid" &&
                    "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100",
                  !row.wrongCount &&
                    pill.status === "no_def" &&
                    "bg-secondary text-secondary-foreground"
                )}
              >
                {pill.text}
              </span>
            ))}
            {row.wrongCount && (
              <span className="text-xs text-amber-600">
                ({row.pills.length} levels, expected {expectedLevels})
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
