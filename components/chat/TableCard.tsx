"use client";

import { useState, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { GripVertical, LayoutDashboard, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import DataGrid, { type DataGridColumn } from "@/components/ui/data-grid";

interface TableConfig {
  columns: string[];
  rows: unknown[][];
  title?: string;
}

interface TableCardProps {
  tableConfig: TableConfig;
  insightSummary: string;
  sourceQuery?: string;
  onAddToDashboard?: () => void;
}

export default function TableCard({
  tableConfig,
  insightSummary,
  sourceQuery,
  onAddToDashboard,
}: TableCardProps) {
  const [dragging, setDragging] = useState(false);

  const ready =
    tableConfig &&
    Array.isArray(tableConfig.columns) &&
    tableConfig.columns.length > 0 &&
    Array.isArray(tableConfig.rows);

  const handleDragStart = useCallback(
    (e: React.DragEvent) => {
      const payload = JSON.stringify({
        tableConfig,
        sourceQuery: sourceQuery ?? "",
        insightSummary,
      });
      e.dataTransfer.setData("application/dashboard-table", payload);
      e.dataTransfer.effectAllowed = "copy";
      setDragging(true);
    },
    [tableConfig, sourceQuery, insightSummary]
  );

  const handleDragEnd = useCallback(() => setDragging(false), []);

  const gridColumns = useMemo<DataGridColumn[]>(() => {
    if (!ready) return [];
    return tableConfig.columns.map((col, idx) => ({
      id: `col_${idx}`,
      header: col,
      accessorKey: col,
      size: Math.max(100, Math.min(250, col.length * 10 + 40)),
    }));
  }, [tableConfig?.columns, ready]);

  const gridData = useMemo<Record<string, unknown>[]>(() => {
    if (!ready) return [];
    return tableConfig.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      tableConfig.columns.forEach((col, idx) => {
        obj[col] = row[idx] ?? null;
      });
      return obj;
    });
  }, [tableConfig?.columns, tableConfig?.rows, ready]);

  return (
    <div
      className={cn(
        "my-3 overflow-hidden rounded-xl border bg-card shadow-sm transition-opacity",
        dragging && "opacity-50"
      )}
      draggable={ready}
      onDragStart={ready ? handleDragStart : undefined}
      onDragEnd={handleDragEnd}
    >
      {tableConfig.title && (
        <div className="flex items-center gap-2 border-b px-4 py-2.5">
          <Table2 className="h-4 w-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">{tableConfig.title}</h4>
        </div>
      )}

      <div className="p-4">
        {ready ? (
          <DataGrid
            columns={gridColumns}
            data={gridData}
            enableSorting
            enableFiltering
            enableColumnResizing
            maxHeight="400px"
            compact
          />
        ) : (
          <div className="flex h-24 items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">
            <Table2 className="mr-2 h-5 w-5" />
            Building table...
          </div>
        )}
      </div>

      {ready && (insightSummary || onAddToDashboard) && (
        <div className="flex items-center gap-3 border-t px-4 py-2.5">
          <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground/50" />
          {insightSummary && (
            <p className="flex-1 text-xs text-muted-foreground italic">
              {insightSummary}
            </p>
          )}
          {onAddToDashboard && (
            <Button
              variant="outline"
              size="sm"
              onClick={onAddToDashboard}
              className="shrink-0 gap-1.5 text-xs"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Add to Dashboard
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
