import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";
import { isSafeIdentifier } from "@/lib/utils";
import Anthropic from "@anthropic-ai/sdk";

interface DetectRequest {
  dataSourceId: string;
  columnName: string;
}

const PHASE1_TOOL: Anthropic.Tool = {
  name: "detect_delimiters",
  description:
    "Analyze dimension values and detect the delimiter structure and level count only.",
  input_schema: {
    type: "object" as const,
    properties: {
      delimiter_mode: {
        type: "string",
        enum: ["global", "position_specific"],
        description:
          "Whether one delimiter is used everywhere (global) or different delimiters at each boundary (position_specific).",
      },
      delimiter: {
        type: "string",
        description:
          "The primary delimiter character(s). If position_specific, provide the most common delimiter.",
      },
      position_delimiters: {
        type: "array",
        description:
          "Position-specific delimiters (only if delimiter_mode is 'position_specific'). Each entry is the delimiter between position N and N+1.",
        items: {
          type: "object",
          properties: {
            position: { type: "number" },
            delimiter: { type: "string" },
          },
          required: ["position", "delimiter"],
        },
      },
      expected_levels: {
        type: "number",
        description: "The number of hierarchical levels/positions detected.",
      },
    },
    required: ["delimiter_mode", "delimiter", "position_delimiters", "expected_levels"],
  },
};

const PHASE2_TOOL: Anthropic.Tool = {
  name: "classify_positions",
  description:
    "Classify each position in the taxonomy: whether it is free_text or constrained, give it a descriptive label, and list valid values if constrained.",
  input_schema: {
    type: "object" as const,
    properties: {
      level_definitions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            position: { type: "number" },
            label: {
              type: "string",
              description: "A descriptive human-readable label for this level.",
            },
            mode: {
              type: "string",
              enum: ["free_text", "constrained"],
              description:
                "free_text if values at this position are highly variable/freeform (e.g. names, IDs, dates); constrained if there is a finite manageable set of valid values.",
            },
            validValues: {
              type: "array",
              items: { type: "string" },
              description:
                "The complete list of valid values if mode is constrained. Empty array if free_text.",
            },
          },
          required: ["position", "label", "mode", "validValues"],
        },
      },
    },
    required: ["level_definitions"],
  },
};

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
    const body: DetectRequest = await request.json();
    const { dataSourceId, columnName } = body;

    if (!isSafeIdentifier(columnName)) {
      return NextResponse.json(
        { error: "Invalid column name" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: source } = await admin
      .from("data_sources")
      .select("table_name, dataset_id")
      .eq("id", dataSourceId)
      .single();

    if (!source?.table_name) {
      return NextResponse.json(
        { error: "Data source table not found" },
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

    const tableName = source.table_name;

    const rows = await executeAdminQuery(
      `SELECT DISTINCT "${columnName}" as val
       FROM "${tableName}"
       WHERE "${columnName}" IS NOT NULL
       ORDER BY val
       LIMIT 200`
    );

    const distinctValues = (rows as Array<{ val: string }>)
      .map((r) => r.val)
      .filter((v) => v.length > 0);

    if (distinctValues.length === 0) {
      return NextResponse.json({
        delimiter_mode: "global",
        delimiter: "/",
        position_delimiters: [],
        expected_levels: 0,
        level_definitions: [],
      });
    }

    const anthropic = new Anthropic();

    // ── Phase 1: Detect delimiters and level count ──
    const phase1Response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      tools: [PHASE1_TOOL],
      tool_choice: { type: "tool", name: "detect_delimiters" },
      messages: [
        {
          role: "user",
          content: `Analyze these dimension values and detect ONLY the delimiter structure and level count.

Identify:
1. What delimiter(s) are used (e.g. /, -, _, >, |, ::, etc.)
2. Whether the delimiter is the same everywhere (global) or varies by position (position_specific)
3. How many hierarchical levels/positions exist

Sample values (up to 200 distinct):
${distinctValues.slice(0, 100).map((v) => `- "${v}"`).join("\n")}`,
        },
      ],
    });

    const phase1Block = phase1Response.content.find((b) => b.type === "tool_use");
    if (!phase1Block || phase1Block.type !== "tool_use") {
      return NextResponse.json(
        { error: "AI delimiter detection failed" },
        { status: 500 }
      );
    }

    const phase1 = phase1Block.input as {
      delimiter_mode: string;
      delimiter: string;
      position_delimiters: Array<{ position: number; delimiter: string }>;
      expected_levels: number;
    };

    const detectedDelimiter = phase1.delimiter;
    const detectedLevels = phase1.expected_levels;
    const delimiterMode = phase1.delimiter_mode;
    const positionDelimiters = phase1.position_delimiters ?? [];

    if (detectedLevels <= 0) {
      return NextResponse.json({
        delimiter_mode: delimiterMode,
        delimiter: detectedDelimiter,
        position_delimiters: positionDelimiters,
        expected_levels: 0,
        level_definitions: [],
      });
    }

    // ── Phase 2: Per-position SQL queries for rich context ──
    // Fetch ALL data source tables for this dataset so queries span all files
    const { data: allSources } = await admin
      .from("data_sources")
      .select("table_name")
      .eq("dataset_id", id);

    const datasetTables = (allSources ?? [])
      .map((s) => s.table_name)
      .filter((t): t is string => !!t);

    if (datasetTables.length === 0) {
      datasetTables.push(tableName);
    }

    const positionData: Array<{
      position: number;
      distinctCount: number;
      topValues: Array<{ value: string; count: number }>;
    }> = [];

    for (let pos = 1; pos <= detectedLevels; pos++) {
      try {
        // Build a UNION ALL across all source tables for this position
        const effectiveDelimiter =
          delimiterMode === "position_specific" && positionDelimiters.length > 0
            ? getDelimiterForSplitPart(pos, positionDelimiters, detectedDelimiter)
            : detectedDelimiter;

        const unionParts = datasetTables.map((tbl) => {
          if (delimiterMode === "position_specific" && positionDelimiters.length > 0) {
            return buildPositionSpecificSubquery(tbl, columnName, pos, positionDelimiters);
          }
          return `SELECT TRIM(split_part("${columnName}", '${escapeSql(effectiveDelimiter)}', ${pos})) as segment FROM "${tbl}" WHERE "${columnName}" IS NOT NULL`;
        });

        const splitQuery = `SELECT segment, COUNT(*) as cnt FROM (${unionParts.join(" UNION ALL ")}) sub WHERE segment IS NOT NULL AND segment != '' GROUP BY segment ORDER BY cnt DESC LIMIT 500`;

        const posRows = await executeAdminQuery(splitQuery);
        const typed = posRows as Array<{ segment: string; cnt: number | string }>;
        const filtered = typed.filter((r) => r.segment && r.segment.trim().length > 0);

        positionData.push({
          position: pos - 1,
          distinctCount: filtered.length,
          topValues: filtered.map((r) => ({
            value: r.segment.trim(),
            count: typeof r.cnt === "number" ? r.cnt : parseInt(String(r.cnt), 10),
          })),
        });
      } catch (sqlErr) {
        // If the split_part query fails, fall back to a simpler approach:
        // just fetch raw distinct values and try to split client-side
        console.error(`Phase 2 SQL failed for position ${pos}:`, sqlErr);
        try {
          const fallbackRows = await executeAdminQuery(
            `SELECT DISTINCT "${columnName}" as val FROM "${tableName}" WHERE "${columnName}" IS NOT NULL LIMIT 500`
          );
          const vals = (fallbackRows as Array<{ val: string }>).map((r) => r.val);
          const segments = new Map<string, number>();
          for (const v of vals) {
            const parts = v.split(detectedDelimiter);
            const seg = parts[pos - 1]?.trim();
            if (seg) segments.set(seg, (segments.get(seg) ?? 0) + 1);
          }
          const sorted = [...segments.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 500);

          positionData.push({
            position: pos - 1,
            distinctCount: sorted.length,
            topValues: sorted.map(([value, count]) => ({ value, count })),
          });
        } catch {
          positionData.push({
            position: pos - 1,
            distinctCount: 0,
            topValues: [],
          });
        }
      }
    }

    // ── Phase 2 AI call: Classify each position with rich data ──
    const positionSummaries = positionData.map((pd) => {
      const topValuesStr = pd.topValues
        .slice(0, 50)
        .map((v) => `"${v.value}" (${v.count}x)`)
        .join(", ");
      return `Position ${pd.position + 1}: ${pd.distinctCount} distinct values. Top values: ${topValuesStr || "(none)"}`;
    });

    const phase2Response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      tools: [PHASE2_TOOL],
      tool_choice: { type: "tool", name: "classify_positions" },
      messages: [
        {
          role: "user",
          content: `Given a taxonomy with ${detectedLevels} positions using delimiter "${detectedDelimiter}" (mode: ${delimiterMode}), classify each position.

For each position I've extracted the actual distinct values with occurrence counts from the database:

${positionSummaries.join("\n\n")}

For each position, determine:
1. A descriptive label (e.g. "Campaign Type", "Region", "Creative Name", "Date", etc.)
2. Whether it is free_text (highly variable, like names/IDs/dates — typically 50+ distinct values with most being unique) or constrained (finite set — typically fewer than 100 distinct values that repeat frequently)
3. If constrained, list ALL the valid values from the data above

Guidelines:
- If a position has many unique values that each appear only once or twice, it's likely free_text
- If a position has a small set of values that repeat frequently, it's constrained
- Include ALL observed values for constrained positions, not just the top ones`,
        },
      ],
    });

    const phase2Block = phase2Response.content.find((b) => b.type === "tool_use");
    if (!phase2Block || phase2Block.type !== "tool_use") {
      return NextResponse.json(
        { error: "AI position classification failed" },
        { status: 500 }
      );
    }

    const phase2 = phase2Block.input as {
      level_definitions: Array<{
        position: number;
        label: string;
        mode: string;
        validValues: string[];
      }>;
    };

    const levelDefs = phase2.level_definitions.map((ld) => ({
      ...ld,
      valuesSource: ld.mode === "constrained" ? "ai_detected" : null,
    }));

    return NextResponse.json({
      delimiter_mode: delimiterMode,
      delimiter: detectedDelimiter,
      position_delimiters: positionDelimiters,
      expected_levels: detectedLevels,
      level_definitions: levelDefs,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Detection failed", details: message },
      { status: 500 }
    );
  }
}

function escapeSql(str: string): string {
  return str.replace(/'/g, "''");
}

function getDelimiterForSplitPart(
  positionOneBased: number,
  positionDelimiters: Array<{ position: number; delimiter: string }>,
  fallback: string
): string {
  const pd = positionDelimiters.find((p) => p.position === positionOneBased - 1);
  return pd?.delimiter ?? fallback;
}

/**
 * Build a sub-SELECT that extracts a specific segment from a value
 * using position-specific delimiters. Uses a progressive split approach.
 */
function buildPositionSpecificSubquery(
  tableName: string,
  columnName: string,
  positionOneBased: number,
  positionDelimiters: Array<{ position: number; delimiter: string }>
): string {
  // For position-specific delimiters, we progressively peel off segments.
  // Position 1: split by delimiter[0], take part 1
  // Position 2: split by delimiter[0], take part 2, then split by delimiter[1], take part 1
  // Position N: split by delim[0] take part 2, split by delim[1] take part 2, ..., split by delim[N-2] take part 2, split by delim[N-1] take part 1

  // Sort delimiters by position
  const sorted = [...positionDelimiters].sort((a, b) => a.position - b.position);

  let expr = `"${columnName}"`;

  if (positionOneBased === 1) {
    // Just take everything before the first delimiter
    const d = sorted[0]?.delimiter ?? "_";
    expr = `split_part(${expr}, '${escapeSql(d)}', 1)`;
  } else {
    // Peel off each preceding segment
    for (let i = 0; i < positionOneBased - 1; i++) {
      const d = sorted[i]?.delimiter ?? "_";
      expr = `split_part(${expr}, '${escapeSql(d)}', 2)`;
    }
    // If there's a delimiter after this position, take part 1 to isolate this segment
    if (positionOneBased - 1 < sorted.length) {
      const d = sorted[positionOneBased - 1]?.delimiter ?? "_";
      expr = `split_part(${expr}, '${escapeSql(d)}', 1)`;
    }
  }

  return `SELECT TRIM(${expr}) as segment FROM "${tableName}" WHERE "${columnName}" IS NOT NULL`;
}
