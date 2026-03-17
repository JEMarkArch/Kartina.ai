import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import Anthropic from "@anthropic-ai/sdk";
import type { Json } from "@/lib/supabase/database.types";

interface CorrectionRequest {
  taxonomyId: string;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.write");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;

  try {
    const body: CorrectionRequest = await request.json();
    const { taxonomyId } = body;

    const admin = createAdminClient();

    const { data: taxonomy } = await admin
      .from("dimension_taxonomies")
      .select("*")
      .eq("id", taxonomyId)
      .single();

    if (!taxonomy) {
      return NextResponse.json(
        { error: "Taxonomy not found" },
        { status: 404 }
      );
    }

    const { data: source } = await admin
      .from("data_sources")
      .select("dataset_id")
      .eq("id", taxonomy.data_source_id!)
      .single();

    if (!source) {
      return NextResponse.json(
        { error: "Source not found" },
        { status: 404 }
      );
    }

    const { data: dataset } = await admin
      .from("datasets")
      .select("id")
      .eq("id", source.dataset_id!)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!dataset) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: violations } = await admin
      .from("taxonomy_violations")
      .select("id, column_value, violation_type, violation_detail")
      .eq("taxonomy_id", taxonomyId)
      .eq("status", "open")
      .limit(200);

    if (!violations || violations.length === 0) {
      return NextResponse.json({ corrections: [] });
    }

    const levelDefs = Array.isArray(taxonomy.level_definitions)
      ? (taxonomy.level_definitions as Array<{
          position: number;
          label: string;
          mode: string;
          validValues: string[];
        }>)
      : [];

    const validValuesContext = levelDefs
      .filter((ld) => ld.mode === "constrained" && ld.validValues.length > 0)
      .map(
        (ld) =>
          `Level ${ld.position} ("${ld.label}"): [${ld.validValues.join(", ")}]`
      )
      .join("\n");

    const violationLines = violations
      .map((v) => {
        const detail =
          v.violation_detail &&
          typeof v.violation_detail === "object" &&
          "message" in (v.violation_detail as Record<string, unknown>)
            ? (v.violation_detail as { message: string }).message
            : v.violation_type;
        return `- ID: ${v.id} | Value: "${v.column_value}" | Issue: ${detail}`;
      })
      .join("\n");

    const anthropic = new Anthropic();
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      tools: [
        {
          name: "propose_corrections",
          description:
            "Propose corrected values for taxonomy violations based on valid value lists.",
          input_schema: {
            type: "object" as const,
            properties: {
              corrections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    violationId: { type: "string" },
                    suggestedValue: { type: "string" },
                    confidence: {
                      type: "number",
                      description: "0-1 confidence score",
                    },
                    reasoning: { type: "string" },
                  },
                  required: [
                    "violationId",
                    "suggestedValue",
                    "confidence",
                    "reasoning",
                  ],
                },
              },
            },
            required: ["corrections"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "propose_corrections" },
      messages: [
        {
          role: "user",
          content: `You are correcting taxonomy violations for a dimension column.

Taxonomy structure:
- Delimiter: "${taxonomy.delimiter}" (mode: ${taxonomy.delimiter_mode ?? "global"})
- Expected levels: ${taxonomy.expected_levels}

Valid values per level:
${validValuesContext || "(no constrained levels)"}

Violations to correct:
${violationLines}

For each violation, propose the most likely correct version of the value that conforms to the taxonomy. Use fuzzy matching, common typo patterns, and the valid value lists to determine corrections.`,
        },
      ],
    });

    const toolBlock = response.content.find((b) => b.type === "tool_use");
    if (!toolBlock || toolBlock.type !== "tool_use") {
      return NextResponse.json(
        { error: "AI correction failed" },
        { status: 500 }
      );
    }

    const result = toolBlock.input as {
      corrections: Array<{
        violationId: string;
        suggestedValue: string;
        confidence: number;
        reasoning: string;
      }>;
    };

    for (const correction of result.corrections) {
      await admin
        .from("taxonomy_violations")
        .update({ ai_suggestion: correction.suggestedValue })
        .eq("id", correction.violationId);
    }

    return NextResponse.json({ corrections: result.corrections });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "AI correction failed", details: message },
      { status: 500 }
    );
  }
}
