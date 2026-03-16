"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import HighchartsWrapper from "./HighchartsWrapper";
import ChartTypeGrid from "./ChartTypeGrid";
import StyleEditor from "./StyleEditor";
import AxesEditor from "./AxesEditor";
import { X, Play, Loader2, Sparkles, Code } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Widget } from "@/components/canvas/useCanvasStore";
import { useCanvasStore } from "@/components/canvas/useCanvasStore";

interface WidgetConfig {
  widget_type: "chart" | "text" | "filter" | "title" | "image";
  chart_config: Record<string, unknown>;
  source_query: string;
  text_content?: string;
  style_overrides: Record<string, unknown>;
  size?: { w: number; h: number };
}

interface LegendConfig {
  enabled?: boolean;
  position?: string;
  align?: string;
  verticalAlign?: string;
  itemStyle?: { fontSize?: string };
  [key: string]: unknown;
}

interface TooltipConfig {
  shared?: boolean;
  format?: string;
  [key: string]: unknown;
}

interface ChartEditorProps {
  widget?: Widget;
  datasetId?: string | null;
  onSave: (config: WidgetConfig) => void;
  onClose: () => void;
}

const LEGEND_POSITIONS = ["top", "bottom", "left", "right", "none"] as const;

export default function ChartEditor({
  widget,
  datasetId,
  onSave,
  onClose,
}: ChartEditorProps) {
  const [activeTab, setActiveTab] = useState("data");
  const [query, setQuery] = useState(widget?.source_query ?? "");
  const [queryResults, setQueryResults] = useState<Record<string, unknown>[] | null>(null);
  const [queryColumns, setQueryColumns] = useState<string[]>([]);
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  const existingConfig = widget?.chart_config ?? {};
  const ec = existingConfig as Record<string, Record<string, unknown> | undefined>;
  const [chartType, setChartType] = useState<string>(
    (ec.chart?.type as string) ?? "column"
  );
  const [styleOverrides, setStyleOverrides] = useState<Record<string, unknown>>(
    (widget?.style_overrides as Record<string, unknown>) ?? {}
  );
  const [axesConfig, setAxesConfig] = useState({
    xAxis: (ec.xAxis as Record<string, unknown>) ?? {},
    yAxis: (ec.yAxis as Record<string, unknown>) ?? {},
    dualYAxis: false,
  });
  const [legendConfig, setLegendConfig] = useState<LegendConfig>(
    (ec.legend as unknown as LegendConfig) ?? { enabled: true, align: "center", verticalAlign: "bottom" }
  );
  const [tooltipConfig, setTooltipConfig] = useState<TooltipConfig>(
    (ec.tooltip as unknown as TooltipConfig) ?? { shared: false }
  );
  const [caption, setCaption] = useState(widget?.text_content ?? "");
  const [rawJson, setRawJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const layout = useCanvasStore((s) => s.layout);
  const currentLayout = widget ? layout.find((l) => l.i === widget.id) : null;
  const [widgetW, setWidgetW] = useState(currentLayout?.w ?? 6);
  const [widgetH, setWidgetH] = useState(currentLayout?.h ?? 4);

  const [dataMode, setDataMode] = useState<"manual" | "ai">("ai");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReasoning, setAiReasoning] = useState<string | null>(null);

  const buildChartOptions = useCallback(() => {
    const base: Record<string, unknown> = {
      chart: { type: chartType, backgroundColor: "transparent" },
      title: { text: "" },
      credits: { enabled: false },
      xAxis: { ...axesConfig.xAxis },
      yAxis: axesConfig.dualYAxis
        ? [
            { ...axesConfig.yAxis, title: { text: axesConfig.yAxis?.title ?? "" } },
            { opposite: true, title: { text: "Secondary" } },
          ]
        : { ...axesConfig.yAxis },
      legend: legendConfig.position === "none"
        ? { enabled: false }
        : {
            enabled: true,
            align: legendConfig.position === "left" || legendConfig.position === "right"
              ? legendConfig.position
              : "center",
            verticalAlign:
              legendConfig.position === "top" || legendConfig.position === "bottom"
                ? legendConfig.position
                : "bottom",
            ...legendConfig.itemStyle
              ? { itemStyle: legendConfig.itemStyle }
              : {},
          },
      tooltip: {
        shared: tooltipConfig.shared ?? false,
        ...(tooltipConfig.format ? { pointFormat: tooltipConfig.format } : {}),
      },
      ...styleOverrides,
    };

    if (queryResults && queryResults.length > 0) {
      const keys = Object.keys(queryResults[0]);
      const categoryKey = keys[0];
      const valueKeys = keys.slice(1);

      const prevXAxis = typeof base.xAxis === "object" && base.xAxis !== null
        ? (base.xAxis as Record<string, unknown>) : {};
      base.xAxis = {
        ...prevXAxis,
        categories: queryResults.map((row) => String(row[categoryKey])),
      };
      const colors = Array.isArray(styleOverrides?.seriesColors)
        ? (styleOverrides.seriesColors as unknown[]) : [];
      base.series = valueKeys.map((key, idx) => ({
        name: key,
        data: queryResults.map((row) => Number(row[key]) || 0),
        ...(colors[idx] ? { color: colors[idx] } : {}),
      }));
    }

    return base;
  }, [chartType, axesConfig, legendConfig, tooltipConfig, styleOverrides, queryResults]);

  const [previewOptions, setPreviewOptions] = useState<Record<string, unknown>>(() =>
    buildChartOptions()
  );

  useEffect(() => {
    setPreviewOptions(buildChartOptions());
  }, [buildChartOptions]);

  async function runQuery() {
    if (!query.trim()) return;
    setQueryLoading(true);
    setQueryError(null);
    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("execute_query", {
      query_text: query,
    }) as { data: Record<string, unknown>[] | null; error: { message: string } | null };
    if (error) {
      setQueryError(error.message);
      setQueryResults(null);
      setQueryColumns([]);
    } else if (Array.isArray(data) && data.length > 0) {
      setQueryResults(data);
      setQueryColumns(Object.keys(data[0]));
    } else {
      setQueryResults([]);
      setQueryColumns([]);
    }
    setQueryLoading(false);
  }

  function handleApplyJson() {
    try {
      const parsed = JSON.parse(rawJson);
      setPreviewOptions(parsed);
      setJsonError(null);
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : "Invalid JSON");
    }
  }

  async function generateSql() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiReasoning(null);
    try {
      const res = await fetch("/api/generate-sql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: aiPrompt, datasetId }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Failed to generate SQL");
      }
      const json = await res.json();
      if (json.sql) {
        setQuery(json.sql);
        setAiReasoning(json.reasoning ?? null);
        setDataMode("manual");
      }
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "Failed to generate SQL");
    } finally {
      setAiLoading(false);
    }
  }

  function handleSave() {
    const options = buildChartOptions();

    // Preserve the original chart_config's series/xAxis data when the user
    // hasn't re-run the query (so queryResults is still null).
    if (!queryResults && widget?.chart_config) {
      const orig = widget.chart_config as Record<string, unknown>;
      if (orig.series && !options.series) {
        options.series = orig.series;
      }
      if (orig.xAxis && !options.xAxis) {
        options.xAxis = orig.xAxis;
      } else if (orig.xAxis && options.xAxis) {
        const existing = typeof options.xAxis === "object" ? (options.xAxis as Record<string, unknown>) : {};
        const origAxis = typeof orig.xAxis === "object" ? (orig.xAxis as Record<string, unknown>) : {};
        if (!existing.categories && origAxis.categories) {
          options.xAxis = { ...existing, categories: origAxis.categories };
        }
      }
    }

    onSave({
      widget_type: "chart",
      chart_config: options,
      source_query: query,
      text_content: caption.trim() || undefined,
      style_overrides: styleOverrides,
      size: { w: widgetW, h: widgetH },
    });
  }

  useEffect(() => {
    setRawJson(JSON.stringify(previewOptions, null, 2));
  }, [previewOptions]);

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative z-50 ml-auto flex h-full w-full max-w-5xl flex-col border-l border-border bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-lg font-semibold">
            {widget ? "Edit Widget" : "New Widget"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="flex w-1/2 flex-col overflow-y-auto border-r border-border">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col flex-1">
              <TabsList className="mx-4 mt-3 flex-wrap">
                <TabsTrigger value="data">Data</TabsTrigger>
                <TabsTrigger value="chart_type">Chart Type</TabsTrigger>
                <TabsTrigger value="style">Style</TabsTrigger>
                <TabsTrigger value="size">Size</TabsTrigger>
                <TabsTrigger value="axes">Axes</TabsTrigger>
                <TabsTrigger value="legend">Legend</TabsTrigger>
                <TabsTrigger value="tooltip">Tooltip</TabsTrigger>
                <TabsTrigger value="advanced">Advanced</TabsTrigger>
              </TabsList>

              <div className="flex-1 overflow-y-auto p-4">
                <TabsContent value="data">
                  <div className="space-y-3">
                    <div className="flex items-center rounded-md bg-muted p-0.5">
                      <button
                        type="button"
                        onClick={() => setDataMode("manual")}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors",
                          dataMode === "manual"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <Code className="h-3.5 w-3.5" />
                        Manual SQL
                      </button>
                      <button
                        type="button"
                        onClick={() => setDataMode("ai")}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors",
                          dataMode === "ai"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Mode
                      </button>
                    </div>

                    {dataMode === "ai" ? (
                      <div className="space-y-3">
                        <Textarea
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          placeholder="Describe the data you want, e.g. 'Show monthly revenue by product category for the last year'"
                          className="min-h-[100px] text-sm"
                        />
                        <Button
                          onClick={generateSql}
                          disabled={aiLoading || !aiPrompt.trim()}
                          size="sm"
                        >
                          {aiLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                          Generate SQL
                        </Button>
                        {aiError && (
                          <p className="text-sm text-destructive">{aiError}</p>
                        )}
                        {aiReasoning && (
                          <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                            {aiReasoning}
                          </div>
                        )}
                        {query && (
                          <div className="space-y-2">
                            <label className="text-xs font-medium text-muted-foreground">Generated SQL</label>
                            <pre className="max-h-32 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-xs">
                              {query}
                            </pre>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDataMode("manual")}
                              >
                                <Code className="mr-1 h-3.5 w-3.5" />
                                Edit SQL
                              </Button>
                              <Button
                                size="sm"
                                onClick={runQuery}
                                disabled={queryLoading}
                              >
                                {queryLoading ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Play className="h-4 w-4" />
                                )}
                                Run Query
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <Textarea
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="SELECT category, SUM(amount) FROM ..."
                          className="min-h-[120px] font-mono text-sm"
                        />
                        <Button
                          onClick={runQuery}
                          disabled={queryLoading || !query.trim()}
                          size="sm"
                        >
                          {queryLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                          Run Query
                        </Button>
                      </>
                    )}

                    {queryError && (
                      <p className="text-sm text-destructive">{queryError}</p>
                    )}
                    {queryResults && queryResults.length > 0 && (
                      <div className="max-h-64 overflow-auto rounded border border-border">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b bg-muted/50">
                              {queryColumns.map((col) => (
                                <th key={col} className="px-2 py-1.5 text-left font-medium">{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {queryResults.slice(0, 50).map((row, idx) => (
                              <tr key={idx} className="border-b last:border-0">
                                {queryColumns.map((col) => (
                                  <td key={col} className="px-2 py-1">{String(row[col] ?? "")}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {queryResults && queryResults.length === 0 && (
                      <p className="text-sm text-muted-foreground">Query returned no results.</p>
                    )}

                    <div className="space-y-2 border-t pt-3">
                      <label className="text-sm font-medium">Chart Caption</label>
                      <div className="flex gap-2">
                        <Input
                          value={caption}
                          onChange={(e) => setCaption(e.target.value)}
                          placeholder="Short description shown below the chart..."
                          className="flex-1 text-sm"
                        />
                        {caption && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => setCaption("")}
                            title="Remove caption"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="chart_type">
                  <ChartTypeGrid
                    selectedType={chartType}
                    onSelect={setChartType}
                  />
                </TabsContent>

                <TabsContent value="style">
                  <StyleEditor
                    style={styleOverrides}
                    onChange={setStyleOverrides}
                  />
                </TabsContent>

                <TabsContent value="size">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Width (columns)</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={2}
                          max={12}
                          value={widgetW}
                          onChange={(e) => setWidgetW(Number(e.target.value))}
                          className="flex-1"
                        />
                        <span className="w-12 text-center text-sm font-medium">{widgetW} / 12</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Dashboard grid has 12 columns. Current: {Math.round((widgetW / 12) * 100)}% width.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Height (rows)</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={2}
                          max={12}
                          value={widgetH}
                          onChange={(e) => setWidgetH(Number(e.target.value))}
                          className="flex-1"
                        />
                        <span className="w-12 text-center text-sm font-medium">{widgetH} rows</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Each row is 80px. Current height: ~{widgetH * 80}px.
                      </p>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="axes">
                  <AxesEditor axes={axesConfig} onChange={setAxesConfig} />
                </TabsContent>

                <TabsContent value="legend">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Position</label>
                      <div className="flex flex-wrap gap-2">
                        {LEGEND_POSITIONS.map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() =>
                              setLegendConfig({ ...legendConfig, position: pos })
                            }
                            className={cn(
                              "rounded-md border px-3 py-1.5 text-sm transition-colors",
                              legendConfig.position === pos
                                ? "border-primary bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                            )}
                          >
                            {pos.charAt(0).toUpperCase() + pos.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">
                        Item Font Size
                      </label>
                      <Input
                        type="number"
                        min={8}
                        max={24}
                        value={legendConfig.itemStyle?.fontSize ?? 12}
                        onChange={(e) =>
                          setLegendConfig({
                            ...legendConfig,
                            itemStyle: {
                              ...legendConfig.itemStyle,
                              fontSize: `${e.target.value}px`,
                            },
                          })
                        }
                        className="w-24"
                      />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="tooltip">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <label className="text-sm font-medium">
                        Shared Tooltip
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setTooltipConfig({
                            ...tooltipConfig,
                            shared: !tooltipConfig.shared,
                          })
                        }
                        className={cn(
                          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                          tooltipConfig.shared ? "bg-primary" : "bg-muted"
                        )}
                      >
                        <span
                          className={cn(
                            "pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg transition-transform",
                            tooltipConfig.shared
                              ? "translate-x-5"
                              : "translate-x-0"
                          )}
                        />
                      </button>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">
                        Point Format
                      </label>
                      <Input
                        value={tooltipConfig.format ?? ""}
                        onChange={(e) =>
                          setTooltipConfig({
                            ...tooltipConfig,
                            format: e.target.value,
                          })
                        }
                        placeholder="{series.name}: <b>{point.y}</b>"
                        className="font-mono text-sm"
                      />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="advanced">
                  <div className="space-y-3">
                    <Textarea
                      value={rawJson}
                      onChange={(e) => setRawJson(e.target.value)}
                      className="min-h-[300px] font-mono text-xs"
                    />
                    {jsonError && (
                      <p className="text-sm text-destructive">{jsonError}</p>
                    )}
                    <Button size="sm" onClick={handleApplyJson}>
                      Apply JSON
                    </Button>
                  </div>
                </TabsContent>
              </div>
            </Tabs>
          </div>

          <div className="flex w-1/2 flex-col p-4">
            <h3 className="mb-2 text-sm font-medium text-muted-foreground">
              Live Preview
            </h3>
            <div className="flex-1 rounded-lg border border-border bg-card p-2">
              {previewOptions?.series ? (
                <HighchartsWrapper options={previewOptions} />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <p className="text-sm text-muted-foreground">
                    Run a query and configure your chart to see a preview
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Apply</Button>
        </div>
      </div>
    </div>
  );
}
