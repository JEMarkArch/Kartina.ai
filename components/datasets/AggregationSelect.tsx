"use client";

import { useState, useCallback } from "react";
import { Select } from "@/components/ui/select";
import { Loader2, Check } from "lucide-react";

const AGGREGATION_OPTIONS = [
  { value: "", label: "None" },
  { value: "sum", label: "Sum" },
  { value: "max", label: "Max" },
  { value: "min", label: "Min" },
  { value: "avg", label: "Avg" },
  { value: "count", label: "Count" },
  { value: "softmax", label: "Softmax" },
] as const;

interface AggregationSelectProps {
  datasetId: string;
  columnName: string;
  currentValue: string | null;
  onUpdated: (aggregation: string | null) => void;
}

export function AggregationSelect({
  datasetId,
  columnName,
  currentValue,
  onUpdated,
}: AggregationSelectProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleChange = useCallback(
    async (newValue: string) => {
      setSaving(true);
      setSaved(false);
      try {
        const res = await fetch(`/api/datasets/${datasetId}/column-settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            columnName,
            aggregation: newValue || null,
          }),
        });
        if (res.ok) {
          const { setting } = await res.json();
          onUpdated(setting.aggregation);
          setSaved(true);
          setTimeout(() => setSaved(false), 1500);
        }
      } finally {
        setSaving(false);
      }
    },
    [datasetId, columnName, onUpdated]
  );

  return (
    <div className="flex items-center gap-2">
      <Select
        value={currentValue ?? ""}
        onChange={(e) => handleChange(e.target.value)}
        className="h-7 w-28 text-xs"
        disabled={saving}
      >
        {AGGREGATION_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
      {saving && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      {saved && <Check className="h-3 w-3 text-green-500" />}
      {!saving && !saved && currentValue && (
        <span className="text-[10px] text-muted-foreground">
          Rollup: {currentValue.toUpperCase()}
        </span>
      )}
    </div>
  );
}
