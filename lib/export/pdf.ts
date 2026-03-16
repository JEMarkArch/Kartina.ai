interface Widget {
  id: string;
  widget_type: "chart" | "text" | "filter";
  chart_config: Record<string, unknown>;
  text_content: string | null;
  source_query: string | null;
  position?: { x: number; y: number; w: number; h: number };
}

interface Dashboard {
  id: string;
  name?: string;
}

export function buildDashboardHtml(
  dashboard: Dashboard,
  widgets: Widget[],
  chartDataMap?: Record<string, Record<string, unknown>[]>
): string {
  const chartWidgets = widgets.filter((w) => w.widget_type === "chart");
  const chartScripts = chartWidgets
    .map((w) => {
      const data = chartDataMap?.[w.id];
      const config = w.chart_config ?? {};
      let series = (config as Record<string, unknown>).series;
      if (data && Array.isArray(data) && data.length > 0 && !series) {
        const keys = Object.keys(data[0]);
        const categoryKey = keys[0];
        const valueKeys = keys.slice(1);
        series = valueKeys.map((key: string) => ({
          name: key,
          data: data.map((row: Record<string, unknown>) => Number(row[key]) || 0),
        }));
        const configRecord = config as Record<string, unknown>;
        configRecord.xAxis = configRecord.xAxis ?? {};
        (configRecord.xAxis as Record<string, unknown>).categories = data.map(
          (row: Record<string, unknown>) => String(row[categoryKey])
        );
      }
      const chartField = (config as Record<string, unknown>).chart as Record<string, unknown> | undefined;
      const opts = {
        ...config,
        chart: { ...chartField, type: chartField?.type ?? "column" },
        credits: { enabled: false },
      };
      const safeJson = JSON.stringify(opts).replace(/<\//g, "<\\/");
      return `Highcharts.chart('chart-${w.id}', ${safeJson});`;
    })
    .join("\n");

  const widgetHtml = widgets
    .map((w) => {
      if (w.widget_type === "text") {
        return `<div class="widget text" data-id="${w.id}"><p>${(w.text_content ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p></div>`;
      }
      if (w.widget_type === "chart") {
        return `<div class="widget chart" data-id="${w.id}" style="min-height:200px"><div id="chart-${w.id}"></div></div>`;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${(dashboard.name ?? "Dashboard").replace(/</g, "&lt;")}</title>
  <script src="https://code.highcharts.com/highcharts.js"></script>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 24px; color: #333; }
    h1 { margin-bottom: 24px; font-size: 1.5rem; }
    .widget { padding: 12px; margin-bottom: 16px; border: 1px solid #e5e7eb; border-radius: 8px; }
    .widget.chart { min-height: 200px; }
    @media print { body { margin: 0; } .widget { break-inside: avoid; } }
  </style>
</head>
<body>
  <h1>${(dashboard.name ?? "Dashboard").replace(/</g, "&lt;")}</h1>
  <div class="widgets">${widgetHtml}</div>
  <script>
    document.addEventListener('DOMContentLoaded', function() {
      ${chartScripts}
    });
  </script>
</body>
</html>`;
}
