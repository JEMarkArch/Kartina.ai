import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import Anthropic from "@anthropic-ai/sdk";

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
    const admin = createAdminClient();

    const { data: dataset } = await admin
      .from("datasets")
      .select("id, name")
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .single();

    if (!dataset) {
      return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    }

    const { data: sources } = await admin
      .from("data_sources")
      .select("schema_meta, file_name")
      .eq("dataset_id", id);

    const schemaSummary = (sources || []).map((s) => ({
      file: s.file_name,
      columns: s.schema_meta,
    }));

    const body = await request.json().catch(() => ({}));
    const columnsFromBody = body.columns;

    const columnContext = columnsFromBody
      ? columnsFromBody
          .map((c: { name: string; type: string }) => `${c.name} (${c.type})`)
          .join(", ")
      : JSON.stringify(schemaSummary);

    const anthropic = new Anthropic();

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: `Given a dataset "${dataset.name}" with these columns: ${columnContext}

Suggest 4-6 useful calculated columns that a data analyst might want. For each suggestion provide:
- name: a snake_case column alias
- formula: a valid PostgreSQL SQL expression using the available column names
- description: one sentence explaining the purpose
- dataType: the resulting PostgreSQL data type (text, numeric, integer, boolean, date, timestamp)

Return ONLY a JSON array of objects with those four fields. No markdown fences, no explanation.`,
        },
      ],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    const raw = textBlock ? textBlock.text : "[]";

    let suggestions;
    try {
      suggestions = JSON.parse(raw);
    } catch {
      const match = raw.match(/\[[\s\S]*\]/);
      suggestions = match ? JSON.parse(match[0]) : [];
    }

    return NextResponse.json({ suggestions });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to suggest formulas", details: message },
      { status: 500 }
    );
  }
}
