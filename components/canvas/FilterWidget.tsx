"use client";

import { useEffect, useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";
import type { Widget } from "./useCanvasStore";
import { useCanvasStore } from "./useCanvasStore";

interface FilterConfig {
  type: "dropdown" | "date_range" | "numeric_range" | "text_search";
  column?: string;
  table?: string;
  scope?: "all" | string[];
  default_value?: string;
}

interface FilterWidgetProps {
  widget: Widget;
  onChange: (value: {
    column: string | undefined;
    type: string;
    operator: string;
    value: unknown;
    scope: "all" | string[] | undefined;
  }) => void;
}

function extractTableFromQuery(sql: string): string | null {
  const match = sql.match(/\bFROM\s+"?([a-zA-Z_][\w]*)"?/i);
  return match ? match[1] : null;
}

export default function FilterWidget({ widget, onChange }: FilterWidgetProps) {
  const config: FilterConfig = (widget.chart_config as unknown as FilterConfig) ?? { type: "dropdown" };
  const widgets = useCanvasStore((s) => s.widgets);

  const [distinctValues, setDistinctValues] = useState<string[]>([]);
  const [dropdownValue, setDropdownValue] = useState<string>(config.default_value ?? "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [numMin, setNumMin] = useState<string>("");
  const [numMax, setNumMax] = useState<string>("");
  const [searchText, setSearchText] = useState("");

  const tableName = useMemo(() => {
    if (config.table) return config.table;
    for (const w of widgets) {
      if (w.widget_type === "chart" && w.source_query) {
        const t = extractTableFromQuery(w.source_query);
        if (t) return t;
      }
    }
    return null;
  }, [config.table, widgets]);

  useEffect(() => {
    if (config.type !== "dropdown" || !config.column || !tableName) return;
    let cancelled = false;
    const supabase = createClient();
    (supabase.rpc as any)("execute_query", {
        query_text: `SELECT DISTINCT "${config.column}" FROM "${tableName}" ORDER BY 1 LIMIT 500`,
      })
      .then(({ data }: { data: unknown }) => {
        if (!cancelled && data && Array.isArray(data)) {
          setDistinctValues(
            data.map((r: Record<string, unknown>) => String(Object.values(r)[0] ?? ""))
          );
        }
      });
    return () => { cancelled = true; };
  }, [config.column, config.type, tableName]);

  function emitChange(value: unknown) {
    const operator =
      config.type === "date_range" ? "between" :
      config.type === "numeric_range" ? "between" :
      config.type === "text_search" ? "like" :
      "eq";
    onChange({
      column: config.column,
      type: config.type,
      operator,
      value,
      scope: config.scope,
    });
  }

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-muted-foreground">
        {config.column || "Filter (unconfigured)"}
      </label>

      {!config.column && (
        <p className="text-[11px] text-muted-foreground">
          Click the edit icon to configure this filter.
        </p>
      )}

      {config.column && config.type === "dropdown" && (
        <select
          value={dropdownValue}
          onChange={(e) => {
            setDropdownValue(e.target.value);
            emitChange(e.target.value || null);
          }}
          className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
        >
          <option value="">All</option>
          {distinctValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      )}

      {config.column && config.type === "date_range" && (
        <div className="flex gap-2">
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              emitChange({ from: e.target.value, to: dateTo });
            }}
            className="h-8 text-xs"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              emitChange({ from: dateFrom, to: e.target.value });
            }}
            className="h-8 text-xs"
          />
        </div>
      )}

      {config.column && config.type === "numeric_range" && (
        <div className="flex gap-2">
          <Input
            type="number"
            placeholder="Min"
            value={numMin}
            onChange={(e) => {
              setNumMin(e.target.value);
              emitChange({
                min: e.target.value ? Number(e.target.value) : null,
                max: numMax ? Number(numMax) : null,
              });
            }}
            className="h-8 text-xs"
          />
          <Input
            type="number"
            placeholder="Max"
            value={numMax}
            onChange={(e) => {
              setNumMax(e.target.value);
              emitChange({
                min: numMin ? Number(numMin) : null,
                max: e.target.value ? Number(e.target.value) : null,
              });
            }}
            className="h-8 text-xs"
          />
        </div>
      )}

      {config.column && config.type === "text_search" && (
        <div className="flex gap-1">
          <Input
            placeholder="Search..."
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              emitChange(e.target.value ? `%${e.target.value}%` : null);
            }}
            className="h-8 text-xs"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => {
                setSearchText("");
                emitChange(null);
              }}
              className="rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
