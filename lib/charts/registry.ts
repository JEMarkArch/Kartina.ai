import type Highcharts from "highcharts";

export type ChartTypeConfig = {
  id: string;
  label: string;
  icon: string;
  category: string;
  highchartsType: string;
  defaultOptions: Partial<Highcharts.Options>;
};

export const CHART_CATEGORIES = [
  "Basic",
  "Distribution",
  "Comparison",
  "Relationship",
  "Specialized",
] as const;

export const CHART_TYPES: ChartTypeConfig[] = [
  {
    id: "line",
    label: "Line",
    icon: "📈",
    category: "Basic",
    highchartsType: "line",
    defaultOptions: {
      chart: { type: "line" },
      plotOptions: { line: { marker: { enabled: true } } },
    },
  },
  {
    id: "spline",
    label: "Spline",
    icon: "〰️",
    category: "Basic",
    highchartsType: "spline",
    defaultOptions: { chart: { type: "spline" } },
  },
  {
    id: "area",
    label: "Area",
    icon: "📊",
    category: "Basic",
    highchartsType: "area",
    defaultOptions: { chart: { type: "area" } },
  },
  {
    id: "areaspline",
    label: "Area Spline",
    icon: "〰️",
    category: "Basic",
    highchartsType: "areaspline",
    defaultOptions: { chart: { type: "areaspline" } },
  },
  {
    id: "column",
    label: "Column",
    icon: "📊",
    category: "Basic",
    highchartsType: "column",
    defaultOptions: { chart: { type: "column" } },
  },
  {
    id: "bar",
    label: "Bar",
    icon: "📊",
    category: "Basic",
    highchartsType: "bar",
    defaultOptions: { chart: { type: "bar" } },
  },
  {
    id: "pie",
    label: "Pie",
    icon: "🥧",
    category: "Basic",
    highchartsType: "pie",
    defaultOptions: { chart: { type: "pie" } },
  },
  {
    id: "donut",
    label: "Donut",
    icon: "🍩",
    category: "Basic",
    highchartsType: "pie",
    defaultOptions: {
      chart: { type: "pie" },
      plotOptions: { pie: { innerSize: "60%" } },
    },
  },
  {
    id: "scatter",
    label: "Scatter",
    icon: "⚫",
    category: "Relationship",
    highchartsType: "scatter",
    defaultOptions: { chart: { type: "scatter" } },
  },
  {
    id: "bubble",
    label: "Bubble",
    icon: "🫧",
    category: "Relationship",
    highchartsType: "bubble",
    defaultOptions: { chart: { type: "bubble" } },
  },
  {
    id: "heatmap",
    label: "Heatmap",
    icon: "🔥",
    category: "Distribution",
    highchartsType: "heatmap",
    defaultOptions: { chart: { type: "heatmap" } },
  },
  {
    id: "treemap",
    label: "Treemap",
    icon: "🗂️",
    category: "Distribution",
    highchartsType: "treemap",
    defaultOptions: { chart: { type: "treemap" } },
  },
  {
    id: "funnel",
    label: "Funnel",
    icon: "🔻",
    category: "Comparison",
    highchartsType: "funnel",
    defaultOptions: { chart: { type: "funnel" } },
  },
  {
    id: "waterfall",
    label: "Waterfall",
    icon: "📉",
    category: "Comparison",
    highchartsType: "waterfall",
    defaultOptions: { chart: { type: "waterfall" } },
  },
  {
    id: "gauge",
    label: "Gauge",
    icon: "⏲️",
    category: "Specialized",
    highchartsType: "gauge",
    defaultOptions: { chart: { type: "gauge" } },
  },
  {
    id: "radar",
    label: "Radar",
    icon: "🕸️",
    category: "Comparison",
    highchartsType: "line",
    defaultOptions: {
      chart: { type: "line", polar: true },
      xAxis: { tickmarkPlacement: "on", lineWidth: 0 },
      yAxis: { gridLineInterpolation: "polygon", lineWidth: 0 },
    },
  },
  {
    id: "sankey",
    label: "Sankey",
    icon: "〰️",
    category: "Relationship",
    highchartsType: "sankey",
    defaultOptions: { chart: { type: "sankey" } },
  },
  {
    id: "wordcloud",
    label: "Word Cloud",
    icon: "☁️",
    category: "Distribution",
    highchartsType: "wordcloud",
    defaultOptions: { chart: { type: "wordcloud" } },
  },
  {
    id: "packedbubble",
    label: "Packed Bubble",
    icon: "🫧",
    category: "Relationship",
    highchartsType: "packedbubble",
    defaultOptions: { chart: { type: "packedbubble" } },
  },
  {
    id: "streamgraph",
    label: "Streamgraph",
    icon: "〰️",
    category: "Distribution",
    highchartsType: "streamgraph",
    defaultOptions: { chart: { type: "streamgraph" } },
  },
  {
    id: "sunburst",
    label: "Sunburst",
    icon: "☀️",
    category: "Distribution",
    highchartsType: "sunburst",
    defaultOptions: { chart: { type: "sunburst" } },
  },
];

export function getChartType(id: string): ChartTypeConfig | undefined {
  return CHART_TYPES.find((t) => t.id === id);
}
