"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sparkles } from "lucide-react";
import type { DashboardTemplate } from "./TemplateGallery";

export interface ColumnOption {
  name: string;
  type?: string;
}

interface TemplateMappingStepProps {
  template: DashboardTemplate;
  datasetColumns: ColumnOption[];
  onConfirm: (mappings: Record<string, string>) => void;
  onCancel: () => void;
}

function suggestMapping(
  required: { name: string; type?: string }[],
  available: ColumnOption[]
): Record<string, string> {
  const result: Record<string, string> = {};
  const lowerAvailable = available.map((c) => ({
    ...c,
    lower: c.name.toLowerCase(),
  }));

  for (const req of required) {
    const reqLower = req.name.toLowerCase();
    const exact = lowerAvailable.find((c) => c.lower === reqLower);
    if (exact) {
      result[req.name] = exact.name;
      continue;
    }
    const partial = lowerAvailable.find(
      (c) => c.lower.includes(reqLower) || reqLower.includes(c.lower)
    );
    if (partial) {
      result[req.name] = partial.name;
      continue;
    }
    const typeMatch =
      req.type &&
      lowerAvailable.find((c) => {
        const t = (c.type ?? "").toLowerCase();
        return (
          t.includes("int") ||
          t.includes("num") ||
          t.includes("float") ||
          t.includes("decimal")
        );
      });
    if (req.type === "number" && typeMatch) {
      result[req.name] = typeMatch.name;
    } else if (available.length > 0) {
      result[req.name] = available[0].name;
    }
  }
  return result;
}

export default function TemplateMappingStep({
  template,
  datasetColumns,
  onConfirm,
  onCancel,
}: TemplateMappingStepProps) {
  const required = template.required_columns ?? [];
  const [mappings, setMappings] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const r of required) {
      if (datasetColumns.length > 0) {
        initial[r.name] = datasetColumns[0].name;
      }
    }
    return initial;
  });

  const handleAutoSuggest = useCallback(() => {
    setMappings(suggestMapping(required, datasetColumns));
  }, [required, datasetColumns]);

  const handleApply = useCallback(() => {
    const resolved: Record<string, string> = {};
    for (const r of required) {
      const mapped = mappings[r.name];
      if (mapped) resolved[r.name] = mapped;
    }
    onConfirm(resolved);
  }, [mappings, required, onConfirm]);

  const allMapped = required.every((r) => mappings[r.name]);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">{template.name}</h3>
        {template.description && (
          <p className="mt-1 text-sm text-muted-foreground">
            {template.description}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label>Map template columns to your dataset</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAutoSuggest}
          >
            <Sparkles className="mr-1.5 h-4 w-4" />
            AI suggest
          </Button>
        </div>

        {required.map((col) => (
          <div key={col.name} className="flex items-center gap-4">
            <Label className="w-32 shrink-0 text-sm">{col.name}</Label>
            <Select
              value={mappings[col.name] ?? ""}
              onChange={(e) =>
                setMappings((prev) => ({
                  ...prev,
                  [col.name]: e.target.value,
                }))
              }
              className="flex-1"
            >
              <option value="">Select column...</option>
              {datasetColumns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                  {c.type ? ` (${c.type})` : ""}
                </option>
              ))}
            </Select>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={handleApply} disabled={!allMapped}>
          Apply Template
        </Button>
      </div>
    </div>
  );
}
