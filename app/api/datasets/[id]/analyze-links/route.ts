import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";
import Anthropic from "@anthropic-ai/sdk";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: { targetDatasetId?: string } = {};
  try {
    body = await request.json();
  } catch {
    // empty body ok
  }

  const { targetDatasetId } = body;

  try {
    const admin = createAdminClient();

    const datasetIds = [id];
    if (targetDatasetId) datasetIds.push(targetDatasetId);

    const { data: dataSources, error: dsError } = await admin
      .from("data_sources")
      .select("id, file_name, table_name, schema_meta, dataset_id")
      .eq("owner_id", user.id)
      .in("dataset_id", datasetIds);

    if (dsError || !dataSources || dataSources.length < 2) {
      return NextResponse.json(
        { error: "Need at least 2 data sources across the selected datasets" },
        { status: 400 }
      );
    }

    const sampleDataBySource: Record<string, unknown[]> = {};
    for (const source of dataSources) {
      if (source.table_name) {
        try {
          const rows = await executeAdminQuery(
            `SELECT * FROM "${source.table_name}" LIMIT 5`
          );
          sampleDataBySource[source.id] = rows as unknown[];
        } catch {
          sampleDataBySource[source.id] = [];
        }
      }
    }

    const sourceSummaries = dataSources.map((s) => ({
      source_id: s.id,
      file_name: s.file_name,
      dataset_id: s.dataset_id,
      columns: s.schema_meta,
      sample_rows: sampleDataBySource[s.id] || [],
    }));

    const anthropic = new Anthropic();
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      system:
        "You are a data analyst. Analyze the provided data source schemas and sample data to identify columns that can be used as join keys between sources from different datasets. Focus on finding relationships ACROSS datasets, not within the same dataset. Use the column_link_analysis tool to return your analysis.",
      tools: [
        {
          name: "column_link_analysis",
          description:
            "Analyze schemas to find join keys between sources from different datasets",
          input_schema: {
            type: "object" as const,
            properties: {
              join_candidates: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    source_a_id: { type: "string" },
                    source_a_column: { type: "string" },
                    source_b_id: { type: "string" },
                    source_b_column: { type: "string" },
                    confidence: { type: "number" },
                    reasoning: { type: "string" },
                    suggested_join_type: {
                      type: "string",
                      enum: ["inner", "left", "right", "full_outer"],
                    },
                  },
                  required: [
                    "source_a_id",
                    "source_a_column",
                    "source_b_id",
                    "source_b_column",
                    "confidence",
                    "reasoning",
                    "suggested_join_type",
                  ],
                  additionalProperties: false,
                },
              },
              duplicate_measures: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    columns: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          source_id: { type: "string" },
                          column_name: { type: "string" },
                        },
                        required: ["source_id", "column_name"],
                        additionalProperties: false,
                      },
                    },
                    recommended_source_of_truth: { type: "string" },
                    reasoning: { type: "string" },
                    risk_level: {
                      type: "string",
                      enum: ["low", "medium", "high"],
                    },
                  },
                  required: [
                    "columns",
                    "recommended_source_of_truth",
                    "reasoning",
                    "risk_level",
                  ],
                  additionalProperties: false,
                },
              },
              column_classifications: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    source_id: { type: "string" },
                    column_name: { type: "string" },
                    classification: {
                      type: "string",
                      enum: ["dimension", "measure"],
                    },
                  },
                  required: ["source_id", "column_name", "classification"],
                  additionalProperties: false,
                },
              },
            },
            required: [
              "join_candidates",
              "duplicate_measures",
              "column_classifications",
            ],
            additionalProperties: false,
          },
        },
      ],
      tool_choice: { type: "tool", name: "column_link_analysis" },
      messages: [
        {
          role: "user",
          content: `Analyze these data sources to find join keys between them. Sources from dataset_id="${id}" should be joined with sources from dataset_id="${targetDatasetId}".\n\n${JSON.stringify(sourceSummaries, null, 2)}`,
        },
      ],
    });

    const toolBlock = response.content.find((b) => b.type === "tool_use");
    if (!toolBlock || toolBlock.type !== "tool_use") {
      return NextResponse.json(
        { error: "AI analysis did not return results" },
        { status: 500 }
      );
    }

    const analysis = toolBlock.input as {
      join_candidates: Array<{
        source_a_id: string;
        source_a_column: string;
        source_b_id: string;
        source_b_column: string;
        confidence: number;
        reasoning: string;
        suggested_join_type: string;
      }>;
      duplicate_measures: Array<{
        columns: Array<{ source_id: string; column_name: string }>;
        recommended_source_of_truth: string;
        reasoning: string;
        risk_level: string;
      }>;
      column_classifications: Array<{
        source_id: string;
        column_name: string;
        classification: string;
      }>;
    };

    return NextResponse.json(analysis);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("analyze-links error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
