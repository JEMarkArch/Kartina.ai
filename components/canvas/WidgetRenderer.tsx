"use client";

import { useEffect, useState, useMemo, useRef, memo } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import FilterWidget from "./FilterWidget";
import { Skeleton } from "@/components/ui/skeleton";
import { useCanvasStore, type Widget } from "./useCanvasStore";
import { AlertTriangle } from "lucide-react";
import { injectFilters } from "@/lib/sql/filter-injector";
import DataGrid, { type DataGridColumn } from "@/components/ui/data-grid";

const HighchartsWrapper = dynamic(
  () => import("@/components/charts/HighchartsWrapper"),
  { ssr: false, loading: () => <Skeleton className="h-full w-full" /> }
);

interface WidgetRendererProps {
  widget: Widget;
  isBuilder?: boolean;
  onUpdateContent?: (updates: Partial<Pick<Widget, "text_content" | "chart_config" | "style_overrides">>) => void;
}

export default memo(function WidgetRenderer({ widget, isBuilder, onUpdateContent }: WidgetRendererProps) {
  const [data, setData] = useState<Record<string, unknown>[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filterValues = useCanvasStore((s) => s.filterValues);
  const setFilterValue = useCanvasStore((s) => s.setFilterValue);
  const supabaseRef = useRef(createClient());

  const activeFilters = useMemo(() => {
    const filters: { column: string; operator: string; value: string | number | boolean | (string | number | boolean)[] }[] = [];
    for (const [key, val] of Object.entries(filterValues)) {
      if (!val) continue;

      if (key.startsWith("__chat__") && typeof val === "object") {
        const f = val as { column: string; operator: string; value: unknown };
        if (f.column && f.operator && f.value !== undefined && f.value !== null) {
          filters.push({ column: f.column, operator: f.operator, value: f.value as string | number | boolean });
        }
        continue;
      }

      if (typeof val === "object" && val !== null) {
        const f = val as { column?: string; operator?: string; value?: unknown; type?: string };
        if (f.column && f.value !== undefined && f.value !== null && f.value !== "") {
          const operator = f.operator ?? "eq";

          if (f.type === "date_range" || f.type === "numeric_range") {
            const range = f.value as { from?: string; to?: string; min?: number | null; max?: number | null };
            if (f.type === "date_range") {
              if (range.from) filters.push({ column: f.column, operator: "gte", value: range.from });
              if (range.to) filters.push({ column: f.column, operator: "lte", value: range.to });
            } else {
              if (range.min != null) filters.push({ column: f.column, operator: "gte", value: range.min });
              if (range.max != null) filters.push({ column: f.column, operator: "lte", value: range.max });
            }
          } else {
            filters.push({ column: f.column, operator, value: f.value as string | number | boolean });
          }
        }
      }
    }
    return filters;
  }, [filterValues]);

  // Stable serialized key for filters to prevent refetching when array reference changes but content doesn't
  const filterKey = useMemo(() => JSON.stringify(activeFilters), [activeFilters]);

  const tableConf = widget.chart_config ?? {};
  const tableColumns = (tableConf.columns as string[]) ?? [];
  const tableRows = (tableConf.rows as unknown[][]) ?? [];

  const tableData = useMemo(
    () =>
      tableRows.map((row) => {
        const obj: Record<string, unknown> = {};
        tableColumns.forEach((col, idx) => {
          obj[col] = (row as unknown[])[idx] ?? null;
        });
        return obj;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(tableColumns), JSON.stringify(tableRows)]
  );

  const tableGridColumns = useMemo<DataGridColumn[]>(
    () =>
      tableColumns.map((col, idx) => ({
        id: `col_${idx}`,
        header: col,
        accessorKey: col,
        size: Math.max(100, Math.min(250, col.length * 10 + 40)),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(tableColumns)]
  );

  useEffect(() => {
    if ((widget.widget_type !== "chart" && widget.widget_type !== "table") || !widget.source_query) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    const baseQuery = widget.source_query;
    const filters = JSON.parse(filterKey) as typeof activeFilters;

    (async () => {
      let queryText = baseQuery;
      if (filters.length > 0) {
        try {
          queryText = await injectFilters(baseQuery, filters);
        } catch (e) {
          console.warn("Filter injection failed, using unfiltered query:", e);
        }
      }

      if (cancelled) return;

      const { data: result, error: err } = await (supabaseRef.current.rpc as any)("execute_query", { query_text: queryText }) as { data: Record<string, unknown>[] | null; error: { message: string } | null };

      if (cancelled) return;
      if (err) {
        setError(err.message);
      } else {
        setData(result);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [widget.source_query, widget.widget_type, filterKey]);

  if (widget.widget_type === "text") {
    const so = (widget.style_overrides ?? {}) as Record<string, unknown>;
    const textStyle: React.CSSProperties = {
      fontFamily: so.fontFamily && so.fontFamily !== "inherit" ? (so.fontFamily as string) : undefined,
      fontSize: so.fontSize ? `${so.fontSize}px` : undefined,
      color: (so.color as string) || undefined,
      textAlign: (so.textAlign as React.CSSProperties["textAlign"]) || undefined,
      lineHeight: (so.lineHeight as number) || undefined,
    };
    return (
      <div className="h-full overflow-auto p-4" style={textStyle}>
        {isBuilder && onUpdateContent ? (
          <textarea
            key={widget.text_content ?? ""}
            className="h-full w-full resize-none bg-transparent outline-none"
            style={{ wordBreak: "break-word", overflowWrap: "break-word", font: "inherit", color: "inherit", textAlign: "inherit", lineHeight: "inherit" }}
            defaultValue={widget.text_content ?? ""}
            onBlur={(e) => onUpdateContent({ text_content: e.target.value })}
            placeholder="Enter text..."
          />
        ) : (
          <p className="whitespace-pre-wrap break-words">
            {widget.text_content ?? ""}
          </p>
        )}
      </div>
    );
  }

  if (widget.widget_type === "title") {
    const so = (widget.style_overrides ?? {}) as Record<string, unknown>;
    const titleStyle: React.CSSProperties = {
      fontFamily: so.fontFamily && so.fontFamily !== "inherit" ? (so.fontFamily as string) : undefined,
      fontSize: so.fontSize ? `${so.fontSize}px` : undefined,
      fontWeight: so.fontWeight ? Number(so.fontWeight) : undefined,
      color: (so.color as string) || undefined,
      textAlign: (so.textAlign as React.CSSProperties["textAlign"]) || undefined,
    };
    const hasSo = !!so.fontSize;
    const level = (so.level as number) ?? 1;
    const sizeClass = hasSo ? "" :
      level <= 1
        ? "text-2xl font-bold"
        : level === 2
          ? "text-xl font-semibold"
          : "text-lg font-medium";
    return (
      <div className="flex h-full items-center overflow-hidden p-4" style={titleStyle}>
        {isBuilder && onUpdateContent ? (
          <input
            key={widget.text_content ?? "Title"}
            className={`w-full min-w-0 bg-transparent outline-none ${sizeClass}`}
            style={{ font: "inherit", color: "inherit", textAlign: "inherit" }}
            defaultValue={widget.text_content ?? "Title"}
            onBlur={(e) => onUpdateContent({ text_content: e.target.value })}
            placeholder="Title"
          />
        ) : (
          <h2 className={`break-words ${sizeClass}`}>{widget.text_content ?? "Title"}</h2>
        )}
      </div>
    );
  }

  if (widget.widget_type === "image") {
    const url =
      (widget.chart_config?.url as string) ??
      (widget.chart_config?.storage_path as string) ??
      "";
    const so = (widget.style_overrides ?? {}) as Record<string, unknown>;
    const objectFit = (so.objectFit as string) ?? "cover";
    const borderRadius = (so.borderRadius as number) ?? 0;
    const altText = (so.altText as string) || widget.text_content || "Dashboard image";
    return (
      <div className="flex h-full flex-col items-center justify-center p-2">
        {url ? (
          <img
            src={url}
            alt={altText}
            className="h-full w-full"
            style={{
              objectFit: objectFit as React.CSSProperties["objectFit"],
              borderRadius: borderRadius === 9999 ? "9999px" : borderRadius ? `${borderRadius}px` : undefined,
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">No image set</p>
        )}
        {widget.text_content && (
          <p className="mt-1 text-center text-xs text-muted-foreground">
            {widget.text_content}
          </p>
        )}
      </div>
    );
  }

  if (widget.widget_type === "table") {
    const title = tableConf.title as string | undefined;

    if (loading) {
      return (
        <div className="flex h-full flex-col gap-2 p-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="flex-1" />
        </div>
      );
    }

    const liveData =
      data && Array.isArray(data) && data.length > 0
        ? data
        : tableData;

    const liveColumns =
      data && Array.isArray(data) && data.length > 0
        ? Object.keys(data[0]).map((col, idx) => ({
            id: `col_${idx}`,
            header: col,
            accessorKey: col,
            size: Math.max(100, Math.min(250, col.length * 10 + 40)),
          }))
        : tableGridColumns;

    return (
      <div className="flex h-full w-full flex-col">
        {title && (
          <div className="border-b px-3 py-2">
            <h4 className="text-sm font-semibold">{title}</h4>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-hidden p-2">
          <DataGrid
            columns={liveColumns}
            data={liveData}
            enableSorting
            enableFiltering
            enableColumnResizing
            maxHeight="100%"
            compact
          />
        </div>
        {widget.text_content && (
          <div className="border-t px-3 py-1.5">
            <p className="text-xs italic text-muted-foreground">
              {widget.text_content}
            </p>
          </div>
        )}
      </div>
    );
  }

  if (widget.widget_type === "filter") {
    return (
      <div className="p-3">
        <FilterWidget
          widget={widget}
          onChange={(value) => setFilterValue(widget.id, value)}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full flex-col gap-2 p-4">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="flex-1" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-destructive">
        <AlertTriangle className="h-6 w-6" />
        <p className="text-center text-xs">{error}</p>
      </div>
    );
  }

  const chartConfig = widget.chart_config ?? {};
  const existingChart = typeof chartConfig.chart === "object" && chartConfig.chart !== null
    ? (chartConfig.chart as Record<string, unknown>) : {};
  const options: Record<string, unknown> = {
    ...chartConfig,
    chart: {
      ...existingChart,
      backgroundColor: "transparent",
      style: { fontFamily: "inherit" },
    },
    credits: { enabled: false },
  };

  if (data && Array.isArray(data) && data.length > 0 && !chartConfig.series) {
    const keys = Object.keys(data[0]);
    const categoryKey = keys[0];
    const valueKeys = keys.slice(1);

    const existingXAxis = typeof options.xAxis === "object" && options.xAxis !== null
      ? (options.xAxis as Record<string, unknown>) : {};
    options.xAxis = {
      ...existingXAxis,
      categories: data.map((row) => String((row as Record<string, unknown>)[categoryKey])),
    };
    options.series = valueKeys.map((key) => ({
      name: key,
      data: data.map((row) => Number((row as Record<string, unknown>)[key]) || 0),
    }));
  }

  const hasBlurb = !!widget.text_content;

  return (
    <div className="flex h-full w-full flex-col">
      <div className={hasBlurb ? "flex-1 min-h-0 p-2" : "h-full p-2"}>
        <HighchartsWrapper options={options} />
      </div>
      {hasBlurb && (
        <div className="border-t px-3 py-1.5">
          <p className="text-xs italic text-muted-foreground">
            {widget.text_content}
          </p>
        </div>
      )}
    </div>
  );
});
