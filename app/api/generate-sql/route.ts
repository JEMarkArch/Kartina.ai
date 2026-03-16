import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { validateQuery } from "@/lib/sql/query-validator";
import Anthropic from "@anthropic-ai/sdk";

interface SchemaMeta {
  name: string;
  original_name?: string;
  type: string;
  distinct_count?: number;
  sample_values?: string[];
}

function buildSchemaDescription(
  dataSources: Array<{
    file_name: string;
    table_name: string;
    schema_meta: SchemaMeta[];
    row_count: number;
  }>
): string {
  return dataSources
    .map((ds) => {
      const cols = (ds.schema_meta ?? [])
        .map((c) => {
          const label =
            c.original_name && c.original_name !== c.name
              ? `"${c.name}" (originally "${c.original_name}", ${c.type})`
              : `"${c.name}" (${c.type})`;
          const extras = [
            c.distinct_count ? `${c.distinct_count} distinct` : "",
            c.sample_values?.length
              ? `samples: ${c.sample_values.slice(0, 3).join(", ")}`
              : "",
          ]
            .filter(Boolean)
            .join(", ");
          return `  - ${label}${extras ? ` [${extras}]` : ""}`;
        })
        .join("\n");
      return `Table: "${ds.table_name}" (from ${ds.file_name}, ${ds.row_count ?? 0} rows)\nColumns:\n${cols}`;
    })
    .join("\n\n");
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "chat.access");
  } catch (err) {
    return handleClientError(err);
  }

  const body = await request.json();
  const { prompt, datasetId } = body;

  if (!prompt || typeof prompt !== "string") {
    return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  }

  const admin = createAdminClient();

  let schemaDescription = "";

  if (datasetId && datasetId !== "__datalake__") {
    const { data: sources } = await admin
      .from("data_sources")
      .select("file_name, table_name, schema_meta, row_count")
      .eq("dataset_id", datasetId);

    if (sources && sources.length > 0) {
      schemaDescription = buildSchemaDescription(sources as any);
    }
  } else {
    const { data: datasets } = await admin
      .from("datasets")
      .select("id, name")
      .eq("workspace_id", ctx.clientId);

    if (datasets && datasets.length > 0) {
      const dsIds = datasets.map((d) => d.id);
      const { data: sources } = await admin
        .from("data_sources")
        .select("file_name, table_name, schema_meta, row_count, dataset_id")
        .in("dataset_id", dsIds);

      if (sources && sources.length > 0) {
        schemaDescription = buildSchemaDescription(sources as any);
      }
    }
  }

  if (!schemaDescription) {
    return NextResponse.json(
      { error: "No data sources found for this dataset" },
      { status: 404 }
    );
  }

  const systemPrompt = `You are a SQL query generator. Given a database schema and a natural language request, generate a single PostgreSQL-compatible SELECT query.

Schema:
${schemaDescription}

Rules:
- Write ONLY a SELECT query — no INSERT, UPDATE, DELETE, DROP, or DDL
- Always double-quote column names (e.g. SELECT "date", "amount" FROM ...)
- Always double-quote table names
- Return at most 500 rows (add LIMIT 500 if needed)
- Respond with ONLY a JSON object: { "sql": "...", "reasoning": "..." }
- The reasoning should briefly explain why you chose this query
- Do NOT wrap the JSON in markdown code fences`;

  try {
    const anthropic = new Anthropic();
    const response = await anthropic.messages.create({
      model: "claude-3-5-haiku-20241022",
      max_tokens: 1024,
      system: systemPrompt,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    let sql = "";
    let reasoning = "";

    try {
      const parsed = JSON.parse(text);
      sql = parsed.sql ?? "";
      reasoning = parsed.reasoning ?? "";
    } catch {
      const sqlMatch = text.match(/SELECT[\s\S]+?;?$/im);
      sql = sqlMatch ? sqlMatch[0].replace(/;$/, "") : text;
      reasoning = "Generated from natural language prompt";
    }

    if (!sql) {
      return NextResponse.json(
        { error: "Failed to generate a valid SQL query" },
        { status: 500 }
      );
    }

    const validation = validateQuery(sql);
    if (!validation.valid) {
      return NextResponse.json(
        { error: `Generated query is invalid: ${validation.error}`, sql, reasoning },
        { status: 400 }
      );
    }

    return NextResponse.json({ sql, reasoning });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "AI generation failed" },
      { status: 500 }
    );
  }
}
