"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Widget } from "./useCanvasStore";
import { useCanvasStore } from "./useCanvasStore";

interface FilterConfig {
  type: "dropdown" | "date_range" | "numeric_range" | "text_search";
  column?: string;
  table?: string;
  scope?: "all" | string[];
  default_value?: string;
}

interface FilterEditDialogProps {
  widget: Widget | null;
  onClose: () => void;
  onSave: (updates: { chart_config: Record<string, unknown> }) => void;
}

function extractTableFromQuery(sql: string): string | null {
  const match = sql.match(/\bFROM\s+"?([a-zA-Z_][\w]*)"?/i);
  return match ? match[1] : null;
}

export default function FilterEditDialog({ widget, onClose, onSave }: FilterEditDialogProps) {
  const widgets = useCanvasStore((s) => s.widgets);
  const config: FilterConfig = (widget?.chart_config as unknown as FilterConfig) ?? { type: "dropdown" };

  const [configType, setConfigType] = useState<FilterConfig["type"]>("dropdown");
  const [configColumn, setConfigColumn] = useState("");
  const [configTable, setConfigTable] = useState("");
  const [configScope, setConfigScope] = useState("all");

  const autoTable = useMemo(() => {
    for (const w of widgets) {
      if (w.widget_type === "chart" && w.source_query) {
        const t = extractTableFromQuery(w.source_query);
        if (t) return t;
      }
    }
    return null;
  }, [widgets]);

  useEffect(() => {
    if (!widget) return;
    setConfigType(config.type ?? "dropdown");
    setConfigColumn(config.column ?? "");
    setConfigTable(config.table ?? "");
    setConfigScope(
      Array.isArray(config.scope) ? config.scope.join(",") : config.scope ?? "all"
    );
  }, [widget]);

  function handleSave() {
    onSave({
      chart_config: {
        type: configType,
        column: configColumn,
        table: configTable || undefined,
        scope: configScope === "all" ? "all" : configScope.split(",").map((s) => s.trim()),
      },
    });
  }

  return (
    <Dialog open={!!widget} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Filter</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Filter Type</label>
            <select
              value={configType}
              onChange={(e) => setConfigType(e.target.value as FilterConfig["type"])}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="dropdown">Dropdown</option>
              <option value="date_range">Date Range</option>
              <option value="numeric_range">Numeric Range</option>
              <option value="text_search">Text Search</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Column</label>
            <Input
              value={configColumn}
              onChange={(e) => setConfigColumn(e.target.value)}
              placeholder="column_name"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">
              Table {autoTable && !configTable ? `(auto-detected: ${autoTable})` : ""}
            </label>
            <Input
              value={configTable}
              onChange={(e) => setConfigTable(e.target.value)}
              placeholder={autoTable ?? "table_name"}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Scope</label>
            <Input
              value={configScope}
              onChange={(e) => setConfigScope(e.target.value)}
              placeholder='all or widget_id1,widget_id2'
            />
            <p className="text-xs text-muted-foreground">
              Use &quot;all&quot; to apply to every chart, or comma-separated widget IDs.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave}>Save</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
