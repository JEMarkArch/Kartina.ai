import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createSSEStream } from "@/lib/ai/stream";
import { validateQuery } from "@/lib/sql/query-validator";
import { executeQuery } from "@/lib/sql/query-executor";
import Anthropic from "@anthropic-ai/sdk";
import type { Json } from "@/lib/supabase/database.types";

const EXECUTE_SQL_TOOL: Anthropic.Tool = {
  name: "execute_sql",
  description:
    "Execute a read-only PostgreSQL SELECT query against the user's dataset tables. " +
    "Returns an object with columns (string[]), rows (unknown[][]), and rowCount (number). " +
    "Use this tool whenever the user asks a question that can be answered from their data — " +
    "counts, aggregations, filtering, ranking, time-series analysis, etc. " +
    "Always double-quote column names in the SQL (e.g. SELECT \"date\", \"cost\" FROM ...). " +
    "If the query fails, the result will contain an error string instead of rows; " +
    "inspect the error and retry with corrected SQL. " +
    "Do NOT use this tool for non-data questions or when the answer is already known from prior results.",
  input_schema: {
    type: "object" as const,
    properties: {
      sql: {
        type: "string",
        description:
          "A PostgreSQL-compatible SELECT query. Column names must be double-quoted. " +
          "Example: SELECT \"campaign_name\", SUM(\"impressions\") FROM ds_abc GROUP BY \"campaign_name\" ORDER BY 2 DESC LIMIT 10",
      },
      reasoning: {
        type: "string",
        description:
          "One sentence explaining why this specific query answers the user's question",
      },
    },
    required: ["sql", "reasoning"],
    additionalProperties: false,
  },
};

const RENDER_CHART_TOOL: Anthropic.Tool = {
  name: "render_chart",
  description:
    "Render an interactive Highcharts visualization from data you have already queried. " +
    "Provide a complete Highcharts configuration object (chart type, series, axes, title, etc.). " +
    "Use this tool PROACTIVELY — you should create charts whenever a visualization would add value, " +
    "not just when the user explicitly asks. Create MULTIPLE charts when appropriate: for example, " +
    "a time-series line chart AND a breakdown pie chart, or a bar chart of top items AND a trend chart. " +
    "Different chart types reveal different aspects of the data. " +
    "The chart_config must be a valid Highcharts options object — the client renders it directly. " +
    "You can call this tool multiple times in a single response to produce several charts. " +
    "Do NOT call this tool without first obtaining data via execute_sql. " +
    "IMPORTANT: The insight_summary is a SHORT caption shown beneath the chart — keep it to one sentence. " +
    "Your detailed interpretation and analysis must be written as regular text AFTER all charts, NOT inside insight_summary.",
  input_schema: {
    type: "object" as const,
    properties: {
      chart_config: {
        type: "object",
        description:
          "A complete Highcharts configuration object. Must include at minimum: " +
          "chart.type (line, bar, column, pie, area, scatter, heatmap, treemap, funnel, gauge, etc.), title.text, " +
          "xAxis/yAxis configuration, and one or more series with data arrays. " +
          "Use the full range of Highcharts chart types — pick whichever best fits the data shape. " +
          "Example: { chart: { type: 'column' }, title: { text: 'Top Campaigns' }, " +
          "xAxis: { categories: ['A','B'] }, series: [{ name: 'Cost', data: [100, 200] }] }",
      },
      insight_summary: {
        type: "string",
        description:
          "A SHORT one-sentence caption for below the chart, e.g. 'Campaign A drove 3x more impressions than any other in Q4'. " +
          "Do NOT put your full analysis here — that goes in your text response after all charts.",
      },
    },
    required: ["chart_config", "insight_summary"],
    additionalProperties: false,
  },
};

const RENDER_TABLE_TOOL: Anthropic.Tool = {
  name: "render_table",
  description:
    "Render a structured data table from data you have already queried. " +
    "Use this when the user asks for a table, report, or when tabular output is more appropriate than a chart " +
    "(e.g. detailed breakdowns, top-N lists, comparisons, raw data summaries). " +
    "You can call this alongside render_chart to provide both views. " +
    "Do NOT call this tool without first obtaining data via execute_sql.",
  input_schema: {
    type: "object" as const,
    properties: {
      table_config: {
        type: "object",
        description:
          "Table configuration object. Must include: columns (string[] of column headers) " +
          "and rows (array of arrays, each inner array matching the columns order). " +
          "Optionally include title (string) for a header above the table. " +
          "Example: { title: 'Top Campaigns', columns: ['Campaign', 'Impressions', 'Clicks'], " +
          "rows: [['Campaign A', 50000, 1200], ['Campaign B', 35000, 800]] }",
        properties: {
          title: { type: "string", description: "Optional table title" },
          columns: {
            type: "array",
            items: { type: "string" },
            description: "Column headers",
          },
          rows: {
            type: "array",
            items: { type: "array" },
            description: "Data rows (each row is an array matching column order)",
          },
        },
        required: ["columns", "rows"],
      },
      insight_summary: {
        type: "string",
        description:
          "A SHORT one-sentence caption for below the table summarizing the key takeaway.",
      },
    },
    required: ["table_config", "insight_summary"],
    additionalProperties: false,
  },
};

function buildSystemPrompt(
  datasetName: string,
  dataSources: Array<{
    file_name: string;
    table_name: string;
    schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>;
    row_count: number;
  }>,
  viewName: string,
  columnLinks: Array<Record<string, unknown>>,
  columnSettings?: Record<string, { aggregation: string | null }>
): string {
  const sourceDescriptions = dataSources
    .map((ds) => {
      const cols = (ds.schema_meta ?? [])
        .map((c) => {
          const label = c.original_name && c.original_name !== c.name
            ? `"${c.name}" (originally "${c.original_name}", ${c.type})`
            : `"${c.name}" (${c.type})`;
          const extras = [
            c.distinct_count ? `${c.distinct_count} distinct` : "",
            c.sample_values?.length ? `samples: ${c.sample_values.slice(0, 3).join(", ")}` : "",
            columnSettings?.[c.name]?.aggregation ? `rollup: ${columnSettings[c.name].aggregation!.toUpperCase()}` : "",
          ].filter(Boolean).join(", ");
          return `  - ${label}${extras ? ` [${extras}]` : ""}`;
        })
        .join("\n");
      return `Table: "${ds.table_name}" (from ${ds.file_name}, ${ds.row_count ?? 0} rows)\nColumns:\n${cols}`;
    })
    .join("\n\n");

  const hasView = columnLinks.length > 0;
  const viewNote = hasView
    ? `\nA joined view "${viewName}" is available that combines the above tables. Prefer querying this view when data spans multiple sources.`
    : "";

  const rollupNote = columnSettings && Object.values(columnSettings).some((s) => s.aggregation)
    ? `\nColumn rollup configuration: When grouping data by dimensions, columns with a configured rollup method MUST use that aggregation function (e.g. if a column has "rollup: SUM", always use SUM() for that column in GROUP BY queries). If no rollup is configured, default to SUM for count-like/additive metrics (impressions, clicks, spend) and AVG for rate-like metrics (cpc, ctr, cpm).`
    : "";

  return `You help users explore their data by writing SQL queries and creating visualizations.

Dataset: "${datasetName}"
${sourceDescriptions}
${viewNote}
${rollupNote}

MANDATORY RESPONSE FLOW — follow these steps for EVERY data question:
1. QUERY: Use execute_sql to fetch the relevant data. Always do this first.
2. VISUALIZE: Use render_chart and/or render_table to present the results. NEVER skip this step. Create MULTIPLE visualizations when different views would add value (e.g. a time-series line chart AND a breakdown pie chart AND a detailed table). Use the full range of Highcharts types: line, column, bar, pie, area, scatter, heatmap, treemap, funnel, gauge, etc. Use render_table for detailed breakdowns, top-N lists, comparisons, and when the user explicitly asks for a table.
3. ANALYZE: Write a thorough text analysis AFTER all charts/tables discussing trends, outliers, comparisons, and actionable takeaways. NEVER skip this step.

NEVER respond with only SQL query results and no chart or table. NEVER respond with charts/tables and no text analysis.
If you call execute_sql, you MUST follow it with render_chart and/or render_table. If you render charts/tables, you MUST follow with a text paragraph analyzing the results.

Additional guidelines:
- Write PostgreSQL-compatible SELECT queries only
- CRITICAL: Always use the exact column names shown in quotes above (e.g. "date", "cost"). These are the actual PostgreSQL column names.
- Always quote column names with double quotes in SQL
- CHART/TABLE CAPTIONS vs ANALYSIS: Each chart/table's insight_summary is a SHORT one-sentence caption shown beneath it. Your full interpretation and analysis must be written as a separate text response AFTER all render_chart/render_table calls. Never put your detailed analysis inside insight_summary.
- Use render_table when the user says "show me a table", "give me a breakdown", "list the top N", or when tabular data is more informative than a chart. Tables are interactive — users can sort, filter, and resize columns.
- If a query fails, explain the error and try an alternative approach
- Keep responses focused on data insights — lead with analysis, not just raw numbers
- For maximum efficiency, invoke multiple independent tools simultaneously rather than sequentially
- When the user asks to build or create a dashboard, use the build_dashboard tool to assemble all relevant charts, tables, and insights into a new dashboard`;
}

function buildDataLakePrompt(
  allSources: Array<{
    file_name: string;
    table_name: string;
    schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>;
    row_count: number;
    datasetName: string;
    datasetId: string;
  }>,
  columnLinks: Array<Record<string, unknown>>,
  allColumnSettings?: Record<string, Record<string, { aggregation: string | null }>>
): string {
  const sourceDescriptions = allSources
    .map((ds) => {
      const dsSettings = allColumnSettings?.[ds.datasetId];
      const cols = (ds.schema_meta ?? [])
        .map((c) => {
          const label = c.original_name && c.original_name !== c.name
            ? `"${c.name}" (originally "${c.original_name}", ${c.type})`
            : `"${c.name}" (${c.type})`;
          const extras = [
            c.distinct_count ? `${c.distinct_count} distinct` : "",
            c.sample_values?.length ? `samples: ${c.sample_values.slice(0, 3).join(", ")}` : "",
            dsSettings?.[c.name]?.aggregation ? `rollup: ${dsSettings[c.name].aggregation!.toUpperCase()}` : "",
          ].filter(Boolean).join(", ");
          return `  - ${label}${extras ? ` [${extras}]` : ""}`;
        })
        .join("\n");
      return `Table: "${ds.table_name}" (from ${ds.file_name}, dataset "${ds.datasetName}", ${ds.row_count ?? 0} rows)\nColumns:\n${cols}`;
    })
    .join("\n\n");

  const linkDesc =
    columnLinks.length > 0
      ? `\nKnown relationships (column_links):\n${columnLinks
          .map(
            (l) =>
              `  - ${l.source_a_col} ↔ ${l.source_b_col} (${l.link_type})`
          )
          .join("\n")}\nUse JOINs across tables when the user asks questions spanning multiple datasets.`
      : "";

  const hasAnyRollup = allColumnSettings && Object.values(allColumnSettings).some(
    (ds) => Object.values(ds).some((s) => s.aggregation)
  );
  const rollupNote = hasAnyRollup
    ? `\nColumn rollup configuration: When grouping data by dimensions, columns with a configured rollup method MUST use that aggregation function (e.g. if a column has "rollup: SUM", always use SUM() for that column in GROUP BY queries). If no rollup is configured, default to SUM for count-like/additive metrics (impressions, clicks, spend) and AVG for rate-like metrics (cpc, ctr, cpm).`
    : "";

  return `You are a Data Lake assistant. The user has uploaded multiple datasets and you can query across ALL of them.

Available tables:
${sourceDescriptions}
${linkDesc}
${rollupNote}

MANDATORY RESPONSE FLOW — follow these steps for EVERY data question:
1. QUERY: Use execute_sql to fetch the relevant data. Always do this first.
2. VISUALIZE: Use render_chart and/or render_table to present the results. NEVER skip this step. Create MULTIPLE visualizations when different views would add value. Use render_table for detailed breakdowns, top-N lists, comparisons, and when the user explicitly asks for a table. Tables are interactive — users can sort, filter, and resize columns.
3. ANALYZE: Write a thorough text analysis AFTER all charts/tables discussing trends, outliers, comparisons, and actionable takeaways. NEVER skip this step.

NEVER respond with only SQL query results and no chart or table. NEVER respond with charts/tables and no text analysis.
If you call execute_sql, you MUST follow it with render_chart and/or render_table.

Additional guidelines:
- Write PostgreSQL-compatible SELECT queries only
- CRITICAL: Always use the exact column names shown in quotes above (e.g. "date", "cost"). These are the actual PostgreSQL column names.
- Always quote column names with double quotes in SQL
- You can JOIN across any tables using the known relationships above
- CHART/TABLE CAPTIONS vs ANALYSIS: Each chart/table's insight_summary is a SHORT one-sentence caption shown beneath it. Your full interpretation and analysis must be written as a separate text response. Never put your detailed analysis inside insight_summary.
- Use render_table when the user says "show me a table", "give me a breakdown", "list the top N", or when tabular data is more informative than a chart.
- If a query fails, explain the error and try an alternative approach
- Think of ALL the data as one unified data lake — help the user discover cross-dataset insights
- Keep responses focused on data insights — lead with analysis, not just raw numbers
- For maximum efficiency, invoke multiple independent tools simultaneously rather than sequentially
- When the user asks to build or create a dashboard, use the build_dashboard tool to assemble all relevant charts, tables, and insights into a new dashboard`;
}

const BUILD_DASHBOARD_TOOL: Anthropic.Tool = {
  name: "build_dashboard",
  description:
    "Create a new dashboard populated with charts and text widgets from the current conversation's analysis. " +
    "Use this when the user asks you to 'build a dashboard', 'create a dashboard', or 'make a dashboard'. " +
    "Include all relevant charts and insights you've generated so far. Give it a descriptive title. " +
    "Each widget needs a type, position (grid coordinates), and appropriate config.",
  input_schema: {
    type: "object" as const,
    properties: {
      title: {
        type: "string",
        description: "Dashboard title (descriptive, e.g. 'Q4 Campaign Performance Overview')",
      },
      widgets: {
        type: "array",
        description: "Array of widgets to place on the dashboard",
        items: {
          type: "object",
          properties: {
            widget_type: {
              type: "string",
              enum: ["chart", "table", "title", "text"],
              description: "Type of widget",
            },
            chart_config: {
              type: "object",
              description: "Highcharts config (required for chart widgets). For table widgets, use this for the table_config object with {title?, columns: string[], rows: unknown[][]}.",
            },
            source_query: {
              type: "string",
              description: "SQL query that produced the data (for chart/table widgets)",
            },
            text_content: {
              type: "string",
              description: "Text content (for title/text widgets) or insight summary (for table widgets)",
            },
            position: {
              type: "object",
              properties: {
                x: { type: "number", description: "Grid x position (0-11)" },
                y: { type: "number", description: "Grid y position" },
                w: { type: "number", description: "Width in grid units (1-12)" },
                h: { type: "number", description: "Height in grid units (min 2)" },
              },
              required: ["x", "y", "w", "h"],
            },
          },
          required: ["widget_type", "position"],
        },
      },
    },
    required: ["title", "widgets"],
    additionalProperties: false,
  },
};

const EDIT_DASHBOARD_TOOL: Anthropic.Tool = {
  name: "edit_dashboard",
  description:
    "Add, update, or remove widgets on the user's currently open dashboard. " +
    "Use this when the user asks you to edit, modify, add to, or remove from their active dashboard. " +
    "For 'add': provide widget_type and config. For 'update': provide widget_id and fields to change. " +
    "For 'remove': provide widget_id.",
  input_schema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["add", "update", "remove"],
        description: "The edit action to perform",
      },
      widget_id: {
        type: "string",
        description: "ID of existing widget (required for update/remove)",
      },
      widget_type: {
        type: "string",
        enum: ["chart", "table", "title", "text", "image"],
        description: "Widget type (required for add). Use 'table' for data table widgets.",
      },
      chart_config: {
        type: "object",
        description: "Highcharts config (for chart widgets)",
      },
      source_query: {
        type: "string",
        description: "SQL query (for chart widgets)",
      },
      text_content: {
        type: "string",
        description: "Text content (for title/text widgets)",
      },
      position: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          w: { type: "number" },
          h: { type: "number" },
        },
        description: "Grid position",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const SET_DASHBOARD_FILTER_TOOL: Anthropic.Tool = {
  name: "set_dashboard_filter",
  description:
    "Set or clear a filter on the user's active dashboard. Use this to control which data the dashboard charts display. " +
    "Call this when the user asks to filter the dashboard, e.g. 'show only campaign X' or 'filter to last 30 days'.",
  input_schema: {
    type: "object" as const,
    properties: {
      column: {
        type: "string",
        description: "Column name to filter on (use the exact double-quoted column name from the schema)",
      },
      operator: {
        type: "string",
        enum: ["eq", "neq", "gt", "gte", "lt", "lte", "in", "between", "like"],
        description: "Comparison operator",
      },
      value: {
        description: "Filter value (string, number, or array for 'in'/'between')",
      },
      clear: {
        type: "boolean",
        description: "If true, remove this column's filter instead of setting it",
      },
    },
    required: ["column"],
    additionalProperties: false,
  },
};

/* eslint-disable @typescript-eslint/no-explicit-any */

const MAX_ROWS_FOR_AI = 50;
const MAX_ROWS_FOR_STORAGE = 200;

/**
 * Truncate tool results so they fit within Anthropic's context window.
 * The full results are sent to the client for display; only a summary goes
 * back to the AI for analysis.
 */
function summarizeToolResult(toolName: string, res: Record<string, unknown> | undefined): string {
  if (!res) return JSON.stringify({});

  if (toolName === "execute_sql") {
    if (res.error) {
      return JSON.stringify({ error: res.error });
    }
    const cols = res.columns as string[] | undefined;
    const rows = res.rows as unknown[][] | undefined;
    const rowCount = (res.rowCount as number) ?? 0;

    const truncatedRows = rows?.slice(0, MAX_ROWS_FOR_AI) ?? [];
    const summary: Record<string, unknown> = {
      columns: cols,
      rows: truncatedRows,
      rowCount,
    };
    if (rowCount > MAX_ROWS_FOR_AI) {
      summary.note = `Showing first ${MAX_ROWS_FOR_AI} of ${rowCount} rows. Summarize trends rather than listing all data.`;
    }
    return JSON.stringify(summary);
  }

  if (toolName === "render_table") {
    return JSON.stringify({ rendered: true, type: "table" });
  }

  if (toolName === "render_chart") {
    return JSON.stringify({ rendered: true, type: "chart" });
  }

  const json = JSON.stringify(res);
  if (json.length > 32_000) {
    return JSON.stringify({ summary: "Result too large to include in AI context", keys: Object.keys(res) });
  }
  return json;
}

/**
 * Create a compact version of a tool result for persistent storage in the
 * messages table. Full query data is streamed to the client over SSE; only a
 * capped subset is kept in the DB to avoid multi-hundred-KB JSONB rows.
 */
function compactToolResult(res: Record<string, unknown>): Record<string, unknown> {
  if (!res.rows || !Array.isArray(res.rows)) return res;
  const rows = res.rows as unknown[][];
  if (rows.length <= MAX_ROWS_FOR_STORAGE) return res;
  return {
    ...res,
    rows: rows.slice(0, MAX_ROWS_FOR_STORAGE),
    rowCount: res.rowCount,
    truncatedForStorage: true,
  };
}

/**
 * Reconstruct stored message content into the alternating
 * assistant / user(tool_result) format the Anthropic API expects.
 *
 * Uses a map-based approach: tool_result blocks are indexed by
 * tool_use_id and skipped during the main scan.  This correctly
 * groups parallel tool_use blocks into a single assistant message
 * regardless of whether the stored format interleaves results
 * (old: [tool_use_1, tool_result_1, tool_use_2, tool_result_2])
 * or groups them (new: [tool_use_1, tool_use_2, tool_result_1, tool_result_2]).
 *
 * Per the Anthropic docs:
 *   - All parallel tool_results must be in ONE user message
 *   - tool_result blocks must come FIRST in user content arrays
 *   - Consecutive same-role messages are merged
 *   - First message must be "user"
 */
function reconstructAnthropicMessages(
  dbMessages: Array<{ role: string; content: any }>
): Anthropic.MessageParam[] {
  const raw: Anthropic.MessageParam[] = [];

  for (const msg of dbMessages) {
    if (msg.role === "user") {
      const text =
        typeof msg.content === "string"
          ? msg.content
          : JSON.stringify(msg.content);
      if (text) raw.push({ role: "user", content: text });
      continue;
    }

    if (msg.role !== "assistant") continue;

    if (typeof msg.content === "string") {
      if (msg.content.trim()) {
        raw.push({ role: "assistant", content: msg.content });
      }
      continue;
    }

    if (!Array.isArray(msg.content) || msg.content.length === 0) continue;

    // Pass 1: build a map of tool_use_id → tool_result block
    const resultMap = new Map<string, any>();
    for (const block of msg.content) {
      if (block.type === "tool_result") {
        resultMap.set(block.tool_use_id, block);
      }
    }

    // Pass 2: process only text + tool_use blocks (skip tool_result)
    let assistantBlocks: any[] = [];
    const pendingToolIds: string[] = [];

    const flushRound = () => {
      if (assistantBlocks.length === 0 && pendingToolIds.length === 0) return;
      if (assistantBlocks.length > 0) {
        raw.push({ role: "assistant", content: assistantBlocks });
        assistantBlocks = [];
      }
      if (pendingToolIds.length > 0) {
        const results: Anthropic.ToolResultBlockParam[] = pendingToolIds
          .map((id) => {
            const r = resultMap.get(id);
            if (!r) return null;
            const content = summarizeToolResult(
              r.tool_name ?? "execute_sql",
              r.result
            );
            const hasError = !!(r.result?.error);
            return {
              type: "tool_result" as const,
              tool_use_id: id,
              content,
              ...(hasError ? { is_error: true } : {}),
            };
          })
          .filter(Boolean) as Anthropic.ToolResultBlockParam[];
        if (results.length > 0) {
          raw.push({ role: "user", content: results });
        }
        pendingToolIds.length = 0;
      }
    };

    for (const block of msg.content) {
      if (block.type === "tool_result") continue;

      if (block.type === "text") {
        if (!block.text) continue;
        if (pendingToolIds.length > 0) flushRound();
        assistantBlocks.push({ type: "text", text: block.text });
      } else if (block.type === "tool_use") {
        assistantBlocks.push({
          type: "tool_use",
          id: block.id,
          name: block.name,
          input: block.input ?? {},
        });
        pendingToolIds.push(block.id);
      }
    }

    flushRound();
  }

  // Merge consecutive same-role messages.  When merging user messages,
  // ensure tool_result blocks come before text blocks (Anthropic requirement).
  const merged: Anthropic.MessageParam[] = [];
  for (const msg of raw) {
    if (merged.length > 0 && merged[merged.length - 1].role === msg.role) {
      const prev = merged[merged.length - 1];
      const toArr = (c: any): any[] =>
        Array.isArray(c) ? c : [{ type: "text", text: c }];
      const combined = [...toArr(prev.content), ...toArr(msg.content)];

      if (msg.role === "user") {
        // tool_result blocks first, then text blocks
        combined.sort((a: any, b: any) => {
          const aIsResult = a.type === "tool_result" ? 0 : 1;
          const bIsResult = b.type === "tool_result" ? 0 : 1;
          return aIsResult - bIsResult;
        });
      }

      merged[merged.length - 1] = {
        role: msg.role,
        content: combined as any,
      };
    } else {
      merged.push(msg);
    }
  }

  // Anthropic requires the first message to be "user"
  while (merged.length > 0 && merged[0].role !== "user") {
    merged.shift();
  }

  return merged;
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat");
  } catch (err) {
    return handleClientError(err);
  }
  const user = ctx.user;

  const body = await request.json();
  const { conversationId, datasetId, message, model, datalake, sourceId, dashboardId } = body;

  if (!conversationId || !message) {
    return new Response(JSON.stringify({ error: "Missing required fields" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!datalake && !datasetId) {
    return new Response(JSON.stringify({ error: "Missing datasetId" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const admin = createAdminClient();

  const { data: conversation } = await admin
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!conversation) {
    return new Response(JSON.stringify({ error: "Conversation not found" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  let systemPrompt: string;

  if (datalake) {
    const { data: allDatasets } = await admin
      .from("datasets")
      .select("id, name, data_sources(id, file_name, table_name, schema_meta, row_count)")
      .eq("workspace_id", ctx.clientId);

    const datasetIds = (allDatasets ?? []).map((ds) => ds.id);

    const { data: allLinks } = datasetIds.length > 0
      ? await admin
          .from("column_links")
          .select("*")
          .in("dataset_id", datasetIds)
      : { data: [] };

    const allSources = (allDatasets ?? []).flatMap((ds) =>
      ((ds.data_sources ?? []) as {
        id: string;
        file_name: string;
        table_name: string;
        schema_meta: { name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }[];
        row_count: number;
      }[]).map((src) => ({ ...src, datasetName: ds.name, datasetId: ds.id }))
    );

    if (!allSources.length) {
      return new Response(JSON.stringify({ error: "No data sources found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const allColumnSettings: Record<string, Record<string, { aggregation: string | null }>> = {};
    if (datasetIds.length > 0) {
      const { data: allSettings } = await admin
        .from("column_settings")
        .select("dataset_id, column_name, aggregation")
        .in("dataset_id", datasetIds);
      for (const s of allSettings ?? []) {
        if (!allColumnSettings[s.dataset_id]) allColumnSettings[s.dataset_id] = {};
        allColumnSettings[s.dataset_id][s.column_name] = { aggregation: s.aggregation };
      }
    }

    systemPrompt = buildDataLakePrompt(allSources, allLinks ?? [], allColumnSettings);
  } else if (sourceId) {
    // File-level chat: scope to a single data source
    const { data: source } = await admin
      .from("data_sources")
      .select("id, file_name, table_name, schema_meta, row_count, dataset_id")
      .eq("id", sourceId)
      .single();

    if (!source) {
      return new Response(JSON.stringify({ error: "Data source not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: dataset } = await admin
      .from("datasets")
      .select("name")
      .eq("id", source.dataset_id!)
      .single();

    const colSettingsMap: Record<string, { aggregation: string | null }> = {};
    if (source.dataset_id) {
      const { data: colSettings } = await admin
        .from("column_settings")
        .select("column_name, aggregation")
        .eq("dataset_id", source.dataset_id);
      for (const s of colSettings ?? []) {
        colSettingsMap[s.column_name] = { aggregation: s.aggregation };
      }
    }

    systemPrompt = buildSystemPrompt(
      `${dataset?.name ?? "Dataset"} — ${source.file_name}`,
      [source as unknown as { file_name: string; table_name: string; schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>; row_count: number }],
      "",
      [],
      colSettingsMap
    );
  } else {
    const { data: dataSources } = await admin
      .from("data_sources")
      .select("id, file_name, table_name, schema_meta, row_count")
      .eq("dataset_id", datasetId);

    const { data: dataset } = await admin
      .from("datasets")
      .select("name")
      .eq("id", datasetId)
      .single();

    const { data: columnLinks } = await admin
      .from("column_links")
      .select("*")
      .eq("dataset_id", datasetId);

    if (!dataSources || !dataset) {
      return new Response(JSON.stringify({ error: "Dataset not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const colSettingsMap: Record<string, { aggregation: string | null }> = {};
    const { data: colSettings } = await admin
      .from("column_settings")
      .select("column_name, aggregation")
      .eq("dataset_id", datasetId);
    for (const s of colSettings ?? []) {
      colSettingsMap[s.column_name] = { aggregation: s.aggregation };
    }

    const viewName = `dv_${datasetId.replace(/-/g, "").slice(0, 12)}`;
    systemPrompt = buildSystemPrompt(
      dataset.name,
      dataSources as unknown as Array<{ file_name: string; table_name: string; schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>; row_count: number }>,
      viewName,
      columnLinks ?? [],
      colSettingsMap
    );
  }

  const { data: existingMessages } = await admin
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  await admin.from("messages").insert({
    conversation_id: conversationId,
    owner_id: user.id,
    role: "user",
    content: message,
  });

  const anthropicMessages: Anthropic.MessageParam[] = reconstructAnthropicMessages(
    (existingMessages ?? []) as { role: string; content: any }[]
  );
  anthropicMessages.push({ role: "user", content: message });

  const { stream, writer } = createSSEStream();

  const processStream = async () => {
    const anthropic = new Anthropic();
    const allBlocks: Record<string, unknown>[] = [];
    let conversationMsgs = [...anthropicMessages];
    let looping = true;
    const MAX_TOOL_ROUNDS = 5;
    let round = 0;

    try {
      while (looping && round < MAX_TOOL_ROUNDS) {
        round++;
        const currentBlocks: any[] = [];
        const toolInputBuffers = new Map<number, string>();
        const toolResults = new Map<string, Record<string, unknown>>();
        let localIdx = -1;
        let stopReason: string | null = null;

        const tools: Anthropic.Tool[] = [EXECUTE_SQL_TOOL, RENDER_CHART_TOOL, RENDER_TABLE_TOOL, BUILD_DASHBOARD_TOOL];
        if (dashboardId) {
          tools.push(SET_DASHBOARD_FILTER_TOOL);
          tools.push(EDIT_DASHBOARD_TOOL);
        }

        const response = await anthropic.messages.create({
          model: model ?? "claude-sonnet-4-20250514",
          max_tokens: 4096,
          system: systemPrompt,
          tools,
          messages: conversationMsgs,
          stream: true,
        });

        for await (const event of response) {
          if (event.type === "content_block_start") {
            localIdx++;
            currentBlocks.push({ ...event.content_block });
            writer.writeEvent({
              type: "content_block_start",
              index: allBlocks.length + localIdx,
              content_block: event.content_block,
            });
          } else if (event.type === "content_block_delta") {
            const block = currentBlocks[localIdx];
            if (event.delta.type === "input_json_delta") {
              const buf = toolInputBuffers.get(localIdx) ?? "";
              toolInputBuffers.set(localIdx, buf + event.delta.partial_json);
            } else if (event.delta.type === "text_delta" && block?.type === "text") {
              block.text = (block.text ?? "") + event.delta.text;
            }
            writer.writeEvent({
              type: "content_block_delta",
              index: allBlocks.length + localIdx,
              delta: event.delta,
            });
          } else if (event.type === "content_block_stop") {
            const block = currentBlocks[localIdx];
            if (block?.type === "tool_use") {
              const inputJson = toolInputBuffers.get(localIdx);
              if (inputJson) {
                try {
                  block.input = JSON.parse(inputJson);
                } catch {
                  /* partial JSON – leave as {} */
                }
              }

              const input = (block.input ?? {}) as Record<string, unknown>;

              if (block.name === "execute_sql") {
                const sql = typeof input.sql === "string" ? input.sql : "";
                const validation = validateQuery(sql);
                let result: Record<string, unknown>;

                if (!validation.valid) {
                  result = { error: validation.error, columns: [], rows: [], rowCount: 0 };
                } else {
                  try {
                    result = await executeQuery(sql, user.id);
                  } catch (e) {
                    result = {
                      error: e instanceof Error ? e.message : "Execution failed",
                      columns: [],
                      rows: [],
                      rowCount: 0,
                    };
                  }
                }

                toolResults.set(block.id, result);
                writer.writeEvent({
                  type: "tool_result",
                  tool_use_id: block.id,
                  tool_name: "execute_sql",
                  result,
                });
              } else if (block.name === "render_chart") {
                const chartResult = {
                  chartConfig: input.chart_config ?? {},
                  insightSummary:
                    typeof input.insight_summary === "string" ? input.insight_summary : "",
                };
                toolResults.set(block.id, chartResult);
                writer.writeEvent({
                  type: "tool_result",
                  tool_use_id: block.id,
                  tool_name: "render_chart",
                  result: chartResult,
                });
              } else if (block.name === "render_table") {
                const tableResult = {
                  tableConfig: input.table_config ?? { columns: [], rows: [] },
                  insightSummary:
                    typeof input.insight_summary === "string" ? input.insight_summary : "",
                };
                toolResults.set(block.id, tableResult);
                writer.writeEvent({
                  type: "tool_result",
                  tool_use_id: block.id,
                  tool_name: "render_table",
                  result: tableResult,
                });
              } else if (block.name === "set_dashboard_filter") {
                const column = typeof input.column === "string" ? input.column : "";
                const operator = typeof input.operator === "string" ? input.operator : "eq";
                const value = input.value;
                const clear = input.clear === true;

                const filterPayload = clear
                  ? { column, clear: true }
                  : { column, operator, value };

                writer.writeEvent({
                  type: "filter_update",
                  ...filterPayload,
                });

                const filterResult = { success: true, filter: filterPayload };
                toolResults.set(block.id, filterResult);
                writer.writeEvent({
                  type: "tool_result",
                  tool_use_id: block.id,
                  tool_name: "set_dashboard_filter",
                  result: filterResult,
                });
              } else if (block.name === "build_dashboard") {
                const title = typeof input.title === "string" ? input.title : "Untitled Dashboard";
                const widgetDefs = Array.isArray(input.widgets) ? input.widgets as Record<string, unknown>[] : [];

                try {
                  const { data: newDash, error: dashErr } = await admin
                    .from("dashboards")
                    .insert({
                      title,
                      owner_id: user.id,
                      workspace_id: ctx.clientId,
                      dataset_id: datalake ? null : (datasetId ?? null),
                      scope: datalake ? "datalake" : "dataset",
                    })
                    .select("id")
                    .single();

                  if (dashErr || !newDash) throw new Error(dashErr?.message ?? "Failed to create dashboard");

                  const widgetInserts = widgetDefs.map((w, idx) => {
                    const pos = (w.position ?? {}) as Record<string, number>;
                    return {
                      id: crypto.randomUUID(),
                      dashboard_id: newDash.id,
                      owner_id: user.id,
                      widget_type: (w.widget_type as string) ?? "chart",
                      chart_config: (w.chart_config ?? {}) as unknown as Json,
                      source_query: (w.source_query as string) ?? null,
                      text_content: (w.text_content as string) ?? null,
                      position: {
                        x: pos.x ?? 0,
                        y: pos.y ?? (idx * 4),
                        w: pos.w ?? 6,
                        h: pos.h ?? 4,
                      },
                    };
                  });

                  if (widgetInserts.length > 0) {
                    await admin.from("widgets").insert(widgetInserts);
                  }

                  const buildResult = { dashboard_id: newDash.id, title, widget_count: widgetInserts.length };
                  toolResults.set(block.id, buildResult);

                  writer.writeEvent({
                    type: "dashboard_created",
                    dashboardId: newDash.id,
                    title,
                  });
                  writer.writeEvent({
                    type: "tool_result",
                    tool_use_id: block.id,
                    tool_name: "build_dashboard",
                    result: buildResult,
                  });
                } catch (e) {
                  const errResult = { error: e instanceof Error ? e.message : "Failed to build dashboard" };
                  toolResults.set(block.id, errResult);
                  writer.writeEvent({
                    type: "tool_result",
                    tool_use_id: block.id,
                    tool_name: "build_dashboard",
                    result: errResult,
                  });
                }
              } else if (block.name === "edit_dashboard") {
                const action = typeof input.action === "string" ? input.action : "add";
                const widgetId = typeof input.widget_id === "string" ? input.widget_id : undefined;
                const targetDashId = dashboardId;

                try {
                  if (!targetDashId) throw new Error("No active dashboard");

                  if (action === "add") {
                    const pos = (input.position ?? {}) as Record<string, number>;
                    const newWidget = {
                      id: crypto.randomUUID(),
                      dashboard_id: targetDashId,
                      owner_id: user.id,
                      widget_type: (input.widget_type as string) ?? "chart",
                      chart_config: (input.chart_config ?? {}) as unknown as Json,
                      source_query: (input.source_query as string) ?? null,
                      text_content: (input.text_content as string) ?? null,
                      position: {
                        x: pos.x ?? 0,
                        y: pos.y ?? 100,
                        w: pos.w ?? 6,
                        h: pos.h ?? 4,
                      },
                    };

                    const { error: insErr } = await admin.from("widgets").insert(newWidget);
                    if (insErr) throw new Error(insErr.message);

                    const editResult = { success: true, action: "add", widget: newWidget };
                    toolResults.set(block.id, editResult);
                    writer.writeEvent({ type: "dashboard_edited", action: "add", widget: newWidget });
                    writer.writeEvent({
                      type: "tool_result",
                      tool_use_id: block.id,
                      tool_name: "edit_dashboard",
                      result: editResult,
                    });
                  } else if (action === "update" && widgetId) {
                    const updates: Record<string, unknown> = {};
                    if (input.chart_config) updates.chart_config = input.chart_config;
                    if (input.source_query !== undefined) updates.source_query = input.source_query;
                    if (input.text_content !== undefined) updates.text_content = input.text_content;
                    if (input.position) updates.position = input.position;
                    if (input.widget_type) updates.widget_type = input.widget_type;

                    const { error: upErr } = await admin
                      .from("widgets")
                      .update(updates)
                      .eq("id", widgetId)
                      .eq("dashboard_id", targetDashId);
                    if (upErr) throw new Error(upErr.message);

                    const editResult = { success: true, action: "update", widget_id: widgetId, updates };
                    toolResults.set(block.id, editResult);
                    writer.writeEvent({ type: "dashboard_edited", action: "update", widget_id: widgetId, updates });
                    writer.writeEvent({
                      type: "tool_result",
                      tool_use_id: block.id,
                      tool_name: "edit_dashboard",
                      result: editResult,
                    });
                  } else if (action === "remove" && widgetId) {
                    const { error: delErr } = await admin
                      .from("widgets")
                      .delete()
                      .eq("id", widgetId)
                      .eq("dashboard_id", targetDashId);
                    if (delErr) throw new Error(delErr.message);

                    const editResult = { success: true, action: "remove", widget_id: widgetId };
                    toolResults.set(block.id, editResult);
                    writer.writeEvent({ type: "dashboard_edited", action: "remove", widget_id: widgetId });
                    writer.writeEvent({
                      type: "tool_result",
                      tool_use_id: block.id,
                      tool_name: "edit_dashboard",
                      result: editResult,
                    });
                  } else {
                    throw new Error(`Invalid action '${action}' or missing widget_id`);
                  }
                } catch (e) {
                  const errResult = { error: e instanceof Error ? e.message : "Failed to edit dashboard" };
                  toolResults.set(block.id, errResult);
                  writer.writeEvent({
                    type: "tool_result",
                    tool_use_id: block.id,
                    tool_name: "edit_dashboard",
                    result: errResult,
                  });
                }
              }
            }
          } else if (event.type === "message_delta") {
            stopReason = (event.delta as any).stop_reason ?? null;
          } else if (event.type === "message_stop") {
            // Push all content blocks first (text + tool_use), then all
            // tool_results.  This mirrors the Anthropic parallel-tool-use
            // format so that reconstructAnthropicMessages can group them
            // correctly: assistant:[text, tool_use_1, tool_use_2] →
            // user:[tool_result_1, tool_result_2].
            for (const block of currentBlocks) {
              allBlocks.push(block);
            }
            for (const block of currentBlocks) {
              if (block.type === "tool_use") {
                const res = toolResults.get(block.id);
                if (res) {
                  allBlocks.push({
                    type: "tool_result",
                    tool_use_id: block.id,
                    tool_name: block.name,
                    result: compactToolResult(res),
                  });
                }
              }
            }

            if (stopReason === "tool_use") {
              const toolResultContent: Anthropic.ToolResultBlockParam[] = [];
              for (const block of currentBlocks) {
                if (block.type === "tool_use") {
                  const res = toolResults.get(block.id);
                  const hasError = !!(res?.error);
                  toolResultContent.push({
                    type: "tool_result",
                    tool_use_id: block.id,
                    content: summarizeToolResult(block.name, res),
                    ...(hasError ? { is_error: true } : {}),
                  });
                }
              }

              // Clean blocks: filter empties and strip non-Anthropic properties
              const assistantContent = currentBlocks
                .filter((b: any) => !(b.type === "text" && !b.text))
                .map((b: any) => {
                  if (b.type === "text") return { type: "text", text: b.text };
                  if (b.type === "tool_use")
                    return { type: "tool_use", id: b.id, name: b.name, input: b.input ?? {} };
                  return b;
                });

              conversationMsgs = [
                ...conversationMsgs,
                { role: "assistant" as const, content: assistantContent },
                { role: "user" as const, content: toolResultContent },
              ];
            } else {
              looping = false;
            }
          }
        }
      }

      const { data: savedMsg } = await admin
        .from("messages")
        .insert({
          conversation_id: conversationId,
          owner_id: user.id,
          role: "assistant",
          content: allBlocks as unknown as Json,
        })
        .select("id")
        .single();

      // Generate a concise title using a fast model (only for new conversations)
      const { data: convRow } = await admin
        .from("conversations")
        .select("title")
        .eq("id", conversationId)
        .single();

      if (!convRow?.title) {
        let titleText: string | null = null;

        try {
          const titleResp = await anthropic.messages.create({
            model: "claude-3-5-haiku-20241022",
            max_tokens: 30,
            messages: [
              {
                role: "user",
                content: `Generate a concise 3-6 word title for a data analysis chat that starts with this question: "${message}". Return ONLY the title, no quotes or punctuation.`,
              },
            ],
          });
          titleText =
            titleResp.content[0]?.type === "text"
              ? titleResp.content[0].text.trim().replace(/^["']|["']$/g, "").slice(0, 80)
              : null;
        } catch {
          // Haiku call failed — fall back to trimmed user message
        }

        if (!titleText) {
          titleText = message.trim().slice(0, 60) + (message.length > 60 ? "..." : "");
        }

        if (titleText) {
          await admin
            .from("conversations")
            .update({ title: titleText })
            .eq("id", conversationId);

          writer.writeEvent({ type: "title_generated", title: titleText });
        }
      }

      writer.writeEvent({
        type: "message_complete",
        message_id: savedMsg?.id,
      });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : "Stream failed";

      // Save partial assistant message so the orphaned user message
      // doesn't corrupt conversation history on the next request.
      if (allBlocks.length > 0) {
        allBlocks.push({ type: "text", text: `\n[Error: ${errMsg}]` });
      } else {
        allBlocks.push({ type: "text", text: `[Error: ${errMsg}]` });
      }
      try {
        await admin.from("messages").insert({
          conversation_id: conversationId,
          owner_id: user.id,
          role: "assistant",
          content: allBlocks as unknown as Json,
        });
      } catch {
        /* best-effort save */
      }

      writer.writeEvent({ type: "error", error: errMsg });
    } finally {
      writer.close();
    }
  };

  processStream();

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
