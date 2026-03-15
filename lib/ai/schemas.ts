import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { JsonSchema } from "./types";

export const ExecuteSqlInput = z.object({
  query: z.string(),
  explanation: z.string(),
});

export const RenderChartInput = z.object({
  chart_type: z.enum([
    "line",
    "spline",
    "area",
    "areaspline",
    "column",
    "bar",
    "pie",
    "donut",
    "scatter",
    "bubble",
    "heatmap",
    "treemap",
    "funnel",
    "waterfall",
    "gauge",
    "radar",
    "sankey",
    "wordcloud",
    "packedbubble",
    "streamgraph",
    "sunburst",
  ]),
  highcharts_options: z.record(z.unknown()),
  insight_summary: z.string(),
});

export const ColumnLinkAnalysis = z.object({
  join_candidates: z.array(
    z.object({
      source_a_id: z.string(),
      source_a_column: z.string(),
      source_b_id: z.string(),
      source_b_column: z.string(),
      confidence: z.number(),
      reasoning: z.string(),
      suggested_join_type: z.enum(["inner", "left", "right", "full_outer"]),
    })
  ),
  duplicate_measures: z.array(
    z.object({
      columns: z.array(
        z.object({
          source_id: z.string(),
          column_name: z.string(),
        })
      ),
      recommended_source_of_truth: z.string(),
      reasoning: z.string(),
      risk_level: z.enum(["low", "medium", "high"]),
    })
  ),
  column_classifications: z.array(
    z.object({
      source_id: z.string(),
      column_name: z.string(),
      classification: z.enum(["dimension", "measure"]),
    })
  ),
});

export const ClassifyLevelValues = z.object({
  valid_values: z.array(
    z.object({
      value: z.string(),
      occurrence_count: z.number(),
      confidence: z.number(),
    })
  ),
  suspect_values: z.array(
    z.object({
      value: z.string(),
      occurrence_count: z.number(),
      likely_correct_form: z.string(),
      reasoning: z.string(),
    })
  ),
});

function toStrictJsonSchema(zodSchema: z.ZodType): JsonSchema {
  const raw = zodToJsonSchema(zodSchema, { target: "openApi3" }) as JsonSchema;

  function addAdditionalPropertiesFalse(node: unknown): unknown {
    if (!node || typeof node !== "object") return node;
    if (Array.isArray(node)) return node.map(addAdditionalPropertiesFalse);

    const obj = node as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj)) {
      result[key] = addAdditionalPropertiesFalse(val);
    }
    if (result.type === "object" && result.properties) {
      result.additionalProperties = false;
    }
    return result;
  }

  return addAdditionalPropertiesFalse(raw) as JsonSchema;
}

const schemaRegistry: Record<string, { zod: z.ZodType; json: JsonSchema }> = {
  execute_sql: { zod: ExecuteSqlInput, json: toStrictJsonSchema(ExecuteSqlInput) },
  render_chart: { zod: RenderChartInput, json: toStrictJsonSchema(RenderChartInput) },
  column_link_analysis: { zod: ColumnLinkAnalysis, json: toStrictJsonSchema(ColumnLinkAnalysis) },
  classify_level_values: { zod: ClassifyLevelValues, json: toStrictJsonSchema(ClassifyLevelValues) },
};

export function getToolSchema(name: string): JsonSchema | undefined {
  return schemaRegistry[name]?.json;
}

export function getZodSchema(name: string): z.ZodType | undefined {
  return schemaRegistry[name]?.zod;
}
