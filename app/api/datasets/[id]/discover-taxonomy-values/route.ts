import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";
import Anthropic from "@anthropic-ai/sdk";

interface DiscoverRequest {
  dataSourceId: string;
  columnName: string;
  delimiter: string;
  levelPosition: number;
}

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

  try {
    const body: DiscoverRequest = await request.json();
    const { dataSourceId, columnName, delimiter, levelPosition } = body;

    const admin = createAdminClient();
    const { data: source } = await admin
      .from("data_sources")
      .select("table_name")
      .eq("id", dataSourceId)
      .single();

    if (!source?.table_name) {
      return NextResponse.json(
        { error: "Data source table not found" },
        { status: 404 }
      );
    }

    const escapedDelimiter = delimiter.replace(/'/g, "''");
    const rows = await executeAdminQuery(
      `SELECT TRIM(split_part("${columnName}", '${escapedDelimiter}', ${levelPosition + 1})) as segment,
              COUNT(*) as cnt
       FROM "${source.table_name}"
       WHERE "${columnName}" IS NOT NULL
       GROUP BY segment
       ORDER BY cnt DESC
       LIMIT 500`
    );

    const distinctValues = (
      rows as Array<{ segment: string; cnt: number }>
    ).filter((r) => r.segment.length > 0);

    const anthropic = new Anthropic();
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      tools: [
        {
          name: "classify_level_values",
          description:
            "Classify taxonomy values into valid canonical values and suspect/malformed values",
          input_schema: {
            type: "object" as const,
            properties: {
              validValues: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    value: { type: "string" },
                    occurrence_count: { type: "number" },
                    confidence: { type: "number" },
                  },
                  required: ["value", "occurrence_count", "confidence"],
                },
              },
              suspectValues: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    value: { type: "string" },
                    occurrence_count: { type: "number" },
                    likely_correct_form: { type: "string" },
                    reasoning: { type: "string" },
                  },
                  required: [
                    "value",
                    "occurrence_count",
                    "likely_correct_form",
                    "reasoning",
                  ],
                },
              },
            },
            required: ["validValues", "suspectValues"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "classify_level_values" },
      messages: [
        {
          role: "user",
          content: `Classify these taxonomy level values. Identify canonical/valid values and flag suspected typos, inconsistencies, or malformed entries.\n\nValues (with occurrence counts):\n${distinctValues
            .map((v) => `- "${v.segment}" (${v.cnt})`)
            .join("\n")}`,
        },
      ],
    });

    const toolBlock = response.content.find((b) => b.type === "tool_use");
    if (!toolBlock || toolBlock.type !== "tool_use") {
      return NextResponse.json(
        { error: "AI classification failed" },
        { status: 500 }
      );
    }

    const result = toolBlock.input as {
      validValues: Array<{
        value: string;
        occurrence_count: number;
        confidence: number;
      }>;
      suspectValues: Array<{
        value: string;
        occurrence_count: number;
        likely_correct_form: string;
        reasoning: string;
      }>;
    };

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Discovery failed", details: message },
      { status: 500 }
    );
  }
}
