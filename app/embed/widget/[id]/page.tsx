import { createAdminClient } from "@/lib/supabase/admin";
import { executeQuery } from "@/lib/sql/query-executor";
import { notFound } from "next/navigation";

interface EmbedWidgetPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; theme?: string; refresh?: string }>;
}

export default async function EmbedWidgetPage({
  params,
  searchParams,
}: EmbedWidgetPageProps) {
  const { id } = await params;
  const { token, theme, refresh } = await searchParams;

  if (!token) return notFound();

  const admin = createAdminClient();

  const { data: widget } = await admin
    .from("widgets")
    .select("id, widget_type, chart_config, source_query, style_overrides, dashboard_id, text_content")
    .eq("id", id)
    .single() as unknown as {
      data: { id: string; widget_type: string | null; chart_config: Record<string, unknown> | null; source_query: string | null; style_overrides: Record<string, unknown> | null; dashboard_id: string; text_content: string | null } | null;
    };

  if (!widget) return notFound();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("id, share_token, is_public, owner_id")
    .eq("id", widget.dashboard_id)
    .single() as unknown as {
      data: { id: string; share_token: string | null; is_public: boolean | null; owner_id: string } | null;
    };

  if (!dashboard || !dashboard.is_public || dashboard.share_token !== token) {
    return notFound();
  }

  let columns: string[] = [];
  let rows: unknown[][] = [];

  if (widget.source_query) {
    try {
      const result = await executeQuery(widget.source_query, dashboard.owner_id);
      columns = result.columns;
      rows = result.rows;
    } catch {
      /* render empty state */
    }
  }

  const isDark = theme === "dark";
  const refreshSeconds = refresh ? parseInt(refresh, 10) : null;
  const chartConfig = (widget.chart_config ?? {}) as Record<string, unknown>;

  return (
    <html lang="en" className={isDark ? "dark" : ""}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Kartina.ai Widget</title>
        {refreshSeconds && refreshSeconds > 0 && (
          <meta httpEquiv="refresh" content={String(refreshSeconds)} />
        )}
        <style>{`
          *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
          html, body { width: 100%; height: 100%; overflow: hidden; }
          body {
            font-family: system-ui, -apple-system, sans-serif;
            background: ${isDark ? "#0a0a0a" : "#ffffff"};
            color: ${isDark ? "#fafafa" : "#0a0a0a"};
          }
          .embed-container {
            width: 100%; height: 100%;
            display: flex; align-items: center; justify-content: center;
            padding: 16px;
          }
          .embed-content { width: 100%; max-height: 100%; overflow: auto; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          th, td { padding: 6px 10px; text-align: left; border-bottom: 1px solid ${isDark ? "#222" : "#e5e5e5"}; }
          th { font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: ${isDark ? "#888" : "#666"}; }
          .chart-placeholder {
            display: flex; align-items: center; justify-content: center;
            height: 300px; border: 1px dashed ${isDark ? "#333" : "#ccc"};
            border-radius: 8px; color: ${isDark ? "#666" : "#999"};
            font-size: 14px;
          }
          .empty { text-align: center; padding: 40px; color: ${isDark ? "#666" : "#999"}; }
        `}</style>
      </head>
      <body>
        <div className="embed-container">
          <div className="embed-content">
            {widget.widget_type === "chart" ? (
              rows.length > 0 ? (
                <div className="chart-placeholder">
                  <span>
                    Chart: {String(chartConfig.type ?? "bar")} — {rows.length} data
                    points ({columns.join(", ")})
                  </span>
                </div>
              ) : (
                <div className="empty">No data available</div>
              )
            ) : widget.widget_type === "text" ? (
              <div
                style={{ padding: 16, fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap" }}
              >
                {widget.text_content ?? ""}
              </div>
            ) : rows.length > 0 ? (
              <table>
                <thead>
                  <tr>
                    {columns.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 100).map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell != null ? String(cell) : ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">No data available</div>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
