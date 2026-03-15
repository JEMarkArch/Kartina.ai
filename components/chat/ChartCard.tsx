"use client";

import { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { BarChart3, GripVertical, LayoutDashboard, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const HighchartsWrapper = dynamic(
  () => import("@/components/charts/HighchartsWrapper"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-48 items-center justify-center rounded-lg bg-muted">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    ),
  }
);

function isChartReady(config: Record<string, unknown>): boolean {
  if (!config || typeof config !== "object") return false;
  const series = config.series;
  if (Array.isArray(series) && series.length > 0) return true;
  if (config.chart && typeof config.chart === "object") return !!series;
  return false;
}

interface ChartCardProps {
  chartConfig: Record<string, unknown>;
  insightSummary: string;
  sourceQuery?: string;
  onAddToDashboard?: () => void;
}

export default function ChartCard({
  chartConfig,
  insightSummary,
  sourceQuery,
  onAddToDashboard,
}: ChartCardProps) {
  const ready = isChartReady(chartConfig);
  const [dragging, setDragging] = useState(false);

  const handleDragStart = useCallback(
    (e: React.DragEvent) => {
      const payload = JSON.stringify({
        chartConfig,
        sourceQuery: sourceQuery ?? "",
        insightSummary,
      });
      e.dataTransfer.setData("application/dashboard-chart", payload);
      e.dataTransfer.effectAllowed = "copy";
      setDragging(true);
    },
    [chartConfig, sourceQuery, insightSummary]
  );

  const handleDragEnd = useCallback(() => setDragging(false), []);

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
      <div className="p-4">
        {!ready ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-lg bg-muted">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              Building chart...
            </span>
          </div>
        ) : typeof window !== "undefined" ? (
          <HighchartsWrapper options={chartConfig} />
        ) : (
          <div className="flex h-48 items-center justify-center gap-2 rounded-lg bg-muted text-sm text-muted-foreground">
            <BarChart3 className="h-5 w-5" />
            Chart preview
          </div>
        )}
      </div>

      {ready && (insightSummary || onAddToDashboard) && (
        <div className="flex items-center gap-3 border-t px-4 py-2.5">
          {ready && (
            <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground/50" />
          )}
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
