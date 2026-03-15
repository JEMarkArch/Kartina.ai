"use client";

import { useRef, useEffect, useMemo, memo, useState } from "react";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import { useTheme } from "@/components/shared/ThemeProvider";

let modulesPromise: Promise<void> | null = null;

async function safeLoad(loader: () => Promise<any>) {
  try {
    const mod = await loader();
    const init = mod?.default ?? mod;
    if (typeof init === "function") init(Highcharts);
  } catch {
    // Module unavailable — skip
  }
}

function ensureModules(): Promise<void> {
  if (modulesPromise) return modulesPromise;
  if (typeof window === "undefined") return Promise.resolve();
  modulesPromise = Promise.all([
    safeLoad(() => import("highcharts/highcharts-more")),
    safeLoad(() => import("highcharts/modules/exporting")),
    safeLoad(() => import("highcharts/modules/export-data")),
    safeLoad(() => import("highcharts/modules/accessibility")),
    safeLoad(() => import("highcharts/modules/heatmap")),
    safeLoad(() => import("highcharts/modules/treemap")),
    safeLoad(() => import("highcharts/modules/sankey")),
    safeLoad(() => import("highcharts/modules/funnel")),
    safeLoad(() => import("highcharts/modules/wordcloud")),
    safeLoad(() => import("highcharts/modules/solid-gauge")),
    safeLoad(() => import("highcharts/modules/drilldown")),
    safeLoad(() => import("highcharts/modules/histogram-bellcurve")),
    safeLoad(() => import("highcharts/modules/bullet")),
    safeLoad(() => import("highcharts/modules/timeline")),
    safeLoad(() => import("highcharts/modules/venn")),
    safeLoad(() => import("highcharts/modules/networkgraph")),
    safeLoad(() => import("highcharts/modules/sunburst")),
    safeLoad(() => import("highcharts/modules/dependency-wheel")),
    safeLoad(() => import("highcharts/modules/item-series")),
    safeLoad(() => import("highcharts/modules/parallel-coordinates")),
    safeLoad(() => import("highcharts/modules/variable-pie")),
    safeLoad(() => import("highcharts/modules/no-data-to-display")),
  ]).then(() => {});
  return modulesPromise;
}

const lightTheme: Highcharts.Options = {
  chart: {
    backgroundColor: "transparent",
    style: { fontFamily: "inherit" },
  },
  title: { style: { color: "#0f172a", fontSize: "14px", fontWeight: "600" } },
  subtitle: { style: { color: "#64748b" } },
  xAxis: {
    labels: { style: { color: "#475569" } },
    title: { style: { color: "#475569" } },
    gridLineColor: "#e2e8f0",
    lineColor: "#cbd5e1",
    tickColor: "#cbd5e1",
  },
  yAxis: {
    labels: { style: { color: "#475569" } },
    title: { style: { color: "#475569" } },
    gridLineColor: "#e2e8f0",
  },
  legend: {
    itemStyle: { color: "#334155", fontWeight: "normal" },
    itemHoverStyle: { color: "#0f172a" },
  },
  tooltip: {
    backgroundColor: "#ffffff",
    borderColor: "#e2e8f0",
    style: { color: "#0f172a" },
    shadow: true,
  },
  plotOptions: { series: { borderWidth: 0 } },
  navigation: {
    buttonOptions: {
      symbolStroke: "#475569",
      theme: {
        fill: "transparent",
        states: {
          hover: { fill: "#f1f5f9" },
          select: { fill: "#e2e8f0" },
        },
      } as any,
    },
    menuStyle: {
      background: "#ffffff",
      border: "1px solid #e2e8f0",
      boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
    },
    menuItemStyle: { color: "#334155", fontSize: "12px", padding: "6px 12px" },
    menuItemHoverStyle: { background: "#f1f5f9", color: "#0f172a" },
  },
  colors: [
    "#6366f1", "#8b5cf6", "#ec4899", "#f43f5e", "#f97316",
    "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6",
  ],
  credits: { enabled: false },
};

const darkTheme: Highcharts.Options = {
  chart: {
    backgroundColor: "transparent",
    style: { fontFamily: "inherit" },
  },
  title: { style: { color: "#f1f5f9", fontSize: "14px", fontWeight: "600" } },
  subtitle: { style: { color: "#94a3b8" } },
  xAxis: {
    labels: { style: { color: "#94a3b8" } },
    title: { style: { color: "#94a3b8" } },
    gridLineColor: "#334155",
    lineColor: "#475569",
    tickColor: "#475569",
  },
  yAxis: {
    labels: { style: { color: "#94a3b8" } },
    title: { style: { color: "#94a3b8" } },
    gridLineColor: "#334155",
  },
  legend: {
    itemStyle: { color: "#cbd5e1", fontWeight: "normal" },
    itemHoverStyle: { color: "#f1f5f9" },
  },
  tooltip: {
    backgroundColor: "#1e293b",
    borderColor: "#334155",
    style: { color: "#f1f5f9" },
    shadow: true,
  },
  plotOptions: { series: { borderWidth: 0 } },
  navigation: {
    buttonOptions: {
      symbolStroke: "#94a3b8",
      theme: {
        fill: "transparent",
        states: {
          hover: { fill: "#334155" },
          select: { fill: "#1e293b" },
        },
      } as any,
    },
    menuStyle: {
      background: "#1e293b",
      border: "1px solid #334155",
      boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
    },
    menuItemStyle: { color: "#cbd5e1", fontSize: "12px", padding: "6px 12px" },
    menuItemHoverStyle: { background: "#334155", color: "#f1f5f9" },
  },
  colors: [
    "#818cf8", "#a78bfa", "#f472b6", "#fb7185", "#fb923c",
    "#facc15", "#4ade80", "#2dd4bf", "#22d3ee", "#60a5fa",
  ],
  credits: { enabled: false },
};

const MUST_BE_FUNCTION = new Set([
  "formatter", "pointFormatter", "labelFormatter", "tooltipFormatter",
  "dataLabelsFormatter", "callback",
]);

const EVENT_HANDLER_KEYS = new Set([
  "click", "mouseOver", "mouseOut", "load", "redraw",
  "selection", "afterAnimate", "legendItemClick", "pointClick",
]);

function sanitizeOptions(obj: any): any {
  if (obj == null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeOptions);
  const result: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (MUST_BE_FUNCTION.has(key) && typeof val !== "function") continue;
    if (EVENT_HANDLER_KEYS.has(key) && typeof val === "string") continue;
    result[key] = val && typeof val === "object" && !Array.isArray(val)
      ? sanitizeOptions(val) : val;
  }
  return result;
}

function deepMerge(target: Record<string, any>, ...sources: Record<string, any>[]): Record<string, any> {
  const result = { ...target };
  for (const source of sources) {
    for (const key of Object.keys(source)) {
      if (
        source[key] && typeof source[key] === "object" && !Array.isArray(source[key]) &&
        result[key] && typeof result[key] === "object" && !Array.isArray(result[key])
      ) {
        result[key] = deepMerge(result[key], source[key]);
      } else {
        result[key] = source[key];
      }
    }
  }
  return result;
}

interface HighchartsWrapperProps {
  options: Highcharts.Options;
  className?: string;
  onChartCreated?: (chart: Highcharts.Chart) => void;
}

export default memo(function HighchartsWrapper({
  options,
  className,
  onChartCreated,
}: HighchartsWrapperProps) {
  const chartRef = useRef<HighchartsReact.RefObject>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const [ready, setReady] = useState(!!modulesPromise);

  useEffect(() => {
    let mounted = true;
    ensureModules().then(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  const themedOptions = useMemo(() => {
    const theme = resolvedTheme === "dark" ? darkTheme : lightTheme;
    const clean = sanitizeOptions(options);
    return deepMerge(theme as Record<string, any>, clean as Record<string, any>) as Highcharts.Options;
  }, [options, resolvedTheme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => {
      chartRef.current?.chart?.reflow();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  if (!ready) {
    return (
      <div className={className ?? "h-full min-h-[200px] w-full"}>
        <div className="flex h-full items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={className ?? "h-full min-h-[200px] w-full"}
    >
      <HighchartsReact
        ref={chartRef}
        highcharts={Highcharts}
        options={themedOptions}
        callback={onChartCreated}
        containerProps={{
          style: { width: "100%", height: "100%", minHeight: "200px" },
        }}
      />
    </div>
  );
});
