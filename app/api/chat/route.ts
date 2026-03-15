import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSSEStream } from "@/lib/ai/stream";
import { validateQuery } from "@/lib/sql/query-validator";
import { executeQuery } from "@/lib/sql/query-executor";
import Anthropic from "@anthropic-ai/sdk";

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

function buildSystemPrompt(
  datasetName: string,
  dataSources: Array<{
    file_name: string;
    table_name: string;
    schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>;
    row_count: number;
  }>,
  viewName: string,
  columnLinks: Array<Record<string, unknown>>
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

  return `You help users explore their data by writing SQL queries and creating visualizations.

Dataset: "${datasetName}"
${sourceDescriptions}
${viewNote}

Guidelines:
- Write PostgreSQL-compatible SELECT queries only
- CRITICAL: Always use the exact column names shown in quotes above (e.g. "date", "cost"). These are the actual PostgreSQL column names. The original file headers may differ from the database column names.
- Always quote column names with double quotes in SQL (e.g. SELECT "date", "impressions" FROM ...)
- Use the execute_sql tool to run queries, then analyze and summarize the results
- CHARTS: Proactively create charts whenever they would help — do NOT wait for the user to ask. When analyzing data, create multiple charts that each show a different angle (e.g. a trend line AND a composition pie chart AND a top-N bar chart). Use the full range of Highcharts types: line, column, bar, pie, area, scatter, heatmap, treemap, funnel, gauge, etc.
- CHART CAPTIONS vs ANALYSIS: Each chart's insight_summary is a SHORT one-sentence caption shown beneath the chart. Your full interpretation and analysis must be written as a separate text response AFTER all render_chart calls. Never put your detailed analysis inside insight_summary.
- RESPONSE STRUCTURE: 1) Query the data, 2) Render chart(s) with short captions, 3) Write a thorough text analysis discussing what the charts reveal — trends, outliers, comparisons, and actionable takeaways.
- If a query fails, explain the error and try an alternative approach
- Keep responses focused on data insights — lead with analysis, not just raw numbers
- For maximum efficiency, whenever you need to perform multiple independent operations, invoke all relevant tools simultaneously rather than sequentially`;
}

function buildDataLakePrompt(
  allSources: Array<{
    file_name: string;
    table_name: string;
    schema_meta: Array<{ name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }>;
    row_count: number;
    datasetName: string;
  }>,
  columnLinks: Array<Record<string, unknown>>
): string {
  const sourceDescriptions = allSources
    .map((ds) => {
      const cols = (ds.schema_meta ?? [])
        .map((c) => {
          const label = c.original_name && c.original_name !== c.name
            ? `"${c.name}" (originally "${c.original_name}", ${c.type})`
            : `"${c.name}" (${c.type})`;
          const extras = [
            c.distinct_count ? `${c.distinct_count} distinct` : "",
            c.sample_values?.length ? `samples: ${c.sample_values.slice(0, 3).join(", ")}` : "",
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

  return `You are a Data Lake assistant. The user has uploaded multiple datasets and you can query across ALL of them.

Available tables:
${sourceDescriptions}
${linkDesc}

Guidelines:
- Write PostgreSQL-compatible SELECT queries only
- CRITICAL: Always use the exact column names shown in quotes above (e.g. "date", "cost"). These are the actual PostgreSQL column names. The original file headers may differ from the database column names.
- Always quote column names with double quotes in SQL (e.g. SELECT "date", "impressions" FROM ...)
- You can JOIN across any tables using the known relationships above
- Use the execute_sql tool to run queries, then analyze and summarize the results
- CHARTS: Proactively create charts whenever they would help — do NOT wait for the user to ask. When analyzing data, create multiple charts that each show a different angle (e.g. a trend line AND a composition pie chart AND a top-N bar chart). Use the full range of Highcharts types: line, column, bar, pie, area, scatter, heatmap, treemap, funnel, gauge, etc.
- CHART CAPTIONS vs ANALYSIS: Each chart's insight_summary is a SHORT one-sentence caption shown beneath the chart. Your full interpretation and analysis must be written as a separate text response AFTER all render_chart calls. Never put your detailed analysis inside insight_summary.
- RESPONSE STRUCTURE: 1) Query the data, 2) Render chart(s) with short captions, 3) Write a thorough text analysis discussing what the charts reveal — trends, outliers, comparisons, and actionable takeaways.
- If a query fails, explain the error and try an alternative approach
- Think of ALL the data as one unified data lake — help the user discover cross-dataset insights
- Keep responses focused on data insights — lead with analysis, not just raw numbers
- For maximum efficiency, whenever you need to perform multiple independent operations, invoke all relevant tools simultaneously rather than sequentially`;
}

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

  return JSON.stringify(res);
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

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
  let systemPrompt: string;

  if (datalake) {
    const { data: allDatasets } = await admin
      .from("datasets")
      .select("id, name, data_sources(id, file_name, table_name, schema_meta, row_count)")
      .eq("owner_id", user.id);

    const { data: allLinks } = await admin
      .from("column_links")
      .select("*")
      .eq("owner_id", user.id);

    const allSources = (allDatasets ?? []).flatMap((ds) =>
      ((ds.data_sources ?? []) as {
        id: string;
        file_name: string;
        table_name: string;
        schema_meta: { name: string; original_name?: string; type: string; distinct_count?: number; sample_values?: string[] }[];
        row_count: number;
      }[]).map((src) => ({ ...src, datasetName: ds.name }))
    );

    if (!allSources.length) {
      return new Response(JSON.stringify({ error: "No data sources found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    systemPrompt = buildDataLakePrompt(allSources, allLinks ?? []);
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
      .eq("id", source.dataset_id)
      .single();

    systemPrompt = buildSystemPrompt(
      `${dataset?.name ?? "Dataset"} — ${source.file_name}`,
      [source],
      "",
      []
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

    const viewName = `dv_${datasetId.replace(/-/g, "").slice(0, 12)}`;
    systemPrompt = buildSystemPrompt(
      dataset.name,
      dataSources,
      viewName,
      columnLinks ?? []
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
    existingMessages ?? []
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

        const tools: Anthropic.Tool[] = [EXECUTE_SQL_TOOL, RENDER_CHART_TOOL];
        if (dashboardId) {
          tools.push(SET_DASHBOARD_FILTER_TOOL);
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
                    result: res,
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
          content: allBlocks,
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
          content: allBlocks,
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
