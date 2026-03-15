"use client";

import { useEffect, useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Settings2, X } from "lucide-react";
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
  const mode = useCanvasStore((s) => s.mode);
  const updateWidget = useCanvasStore((s) => s.updateWidget);
  const widgets = useCanvasStore((s) => s.widgets);

  const [distinctValues, setDistinctValues] = useState<string[]>([]);
  const [dropdownValue, setDropdownValue] = useState<string>(config.default_value ?? "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [numMin, setNumMin] = useState<string>("");
  const [numMax, setNumMax] = useState<string>("");
  const [searchText, setSearchText] = useState("");
  const [showConfig, setShowConfig] = useState(false);
  const [configColumn, setConfigColumn] = useState(config.column ?? "");
  const [configTable, setConfigTable] = useState(config.table ?? "");
  const [configType, setConfigType] = useState<FilterConfig["type"]>(config.type ?? "dropdown");
  const [configScope, setConfigScope] = useState<string>(
    Array.isArray(config.scope) ? config.scope.join(",") : config.scope ?? "all"
  );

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
    const supabase = createClient();
    supabase
      .rpc("execute_query", {
        query_text: `SELECT DISTINCT "${config.column}" FROM "${tableName}" ORDER BY 1 LIMIT 500`,
      })
      .then(({ data }) => {
        if (data && Array.isArray(data)) {
          setDistinctValues(
            data.map((r: Record<string, unknown>) => String(Object.values(r)[0] ?? ""))
          );
        }
      });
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

  function saveConfig() {
    updateWidget(widget.id, {
      chart_config: {
        type: configType,
        column: configColumn,
        table: configTable || undefined,
        scope: configScope === "all" ? "all" : configScope.split(",").map((s) => s.trim()),
      },
    });
    setShowConfig(false);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-muted-foreground">
          {config.column || "Filter (unconfigured)"}
        </label>
        {mode === "builder" && (
          <button
            type="button"
            onClick={() => setShowConfig(!showConfig)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {showConfig && mode === "builder" && (
        <div className="space-y-2 rounded-md border border-border p-2">
          <div>
            <label className="text-[11px] text-muted-foreground">Filter Type</label>
            <select
              value={configType}
              onChange={(e) => setConfigType(e.target.value as FilterConfig["type"])}
              className="h-7 w-full rounded border border-input bg-background px-2 text-xs"
            >
              <option value="dropdown">Dropdown</option>
              <option value="date_range">Date Range</option>
              <option value="numeric_range">Numeric Range</option>
              <option value="text_search">Text Search</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground">Column</label>
            <Input
              value={configColumn}
              onChange={(e) => setConfigColumn(e.target.value)}
              placeholder="column_name"
              className="h-7 text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground">
              Table {tableName && !configTable ? `(auto: ${tableName})` : ""}
            </label>
            <Input
              value={configTable}
              onChange={(e) => setConfigTable(e.target.value)}
              placeholder={tableName ?? "table_name"}
              className="h-7 text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground">Scope (widget IDs or &quot;all&quot;)</label>
            <Input
              value={configScope}
              onChange={(e) => setConfigScope(e.target.value)}
              placeholder="all or widget_id1,widget_id2"
              className="h-7 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setShowConfig(false)} className="h-7 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={saveConfig} className="h-7 text-xs">
              Apply
            </Button>
          </div>
        </div>
      )}

      {!config.column && !showConfig && (
        <p className="text-[11px] text-muted-foreground">
          Click the gear icon to configure this filter.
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
