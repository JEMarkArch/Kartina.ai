import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";
import { isSafeIdentifier } from "@/lib/utils";
import type { Json } from "@/lib/supabase/database.types";

interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

interface PositionDelimiter {
  position: number;
  delimiter: string;
}

interface TaxonomyRequest {
  dataSourceId: string;
  columnName: string;
  taxonomyId?: string;
  delimiterMode?: "global" | "position_specific";
  delimiter: string;
  positionDelimiters?: PositionDelimiter[];
  expectedLevels: number;
  levelDefinitions: LevelDefinition[];
  violationMode: "flag" | "exclude" | "include_only";
}

function splitWithPositionDelimiters(
  value: string,
  positionDelimiters: PositionDelimiter[]
): string[] {
  if (positionDelimiters.length === 0) return [value];

  const segments: string[] = [];
  let remaining = value;

  for (let i = 0; i < positionDelimiters.length; i++) {
    const delim = positionDelimiters[i].delimiter;
    const idx = remaining.indexOf(delim);
    if (idx === -1) {
      segments.push(remaining);
      remaining = "";
      break;
    }
    segments.push(remaining.slice(0, idx));
    remaining = remaining.slice(idx + delim.length);
  }

  if (remaining || segments.length <= positionDelimiters.length) {
    segments.push(remaining);
  }

  return segments;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "datasets.read");
  } catch (err) {
    return handleClientError(err);
  }

  const { id } = await params;
  const url = new URL(request.url);
  const taxonomyId = url.searchParams.get("taxonomyId");

  if (!taxonomyId) {
    return NextResponse.json({ error: "taxonomyId is required" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: taxonomy, error } = await admin
    .from("dimension_taxonomies")
    .select("*")
    .eq("id", taxonomyId)
    .single();

  if (error || !taxonomy) {
    return NextResponse.json({ error: "Taxonomy not found" }, { status: 404 });
  }

  const { data: source } = await admin
    .from("data_sources")
    .select("dataset_id")
    .eq("id", taxonomy.data_source_id)
    .single();

  if (!source || source.dataset_id !== id) {
    return NextResponse.json({ error: "Taxonomy not found for this dataset" }, { status: 404 });
  }

  const { data: dataset } = await admin
    .from("datasets")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ taxonomy });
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
  const user = ctx.user;

  const { id } = await params;

  try {
    const body: TaxonomyRequest = await request.json();
    const {
      dataSourceId,
      columnName,
      taxonomyId,
      delimiterMode = "global",
      delimiter,
      positionDelimiters,
      expectedLevels,
      levelDefinitions,
      violationMode,
    } = body;

    const admin = createAdminClient();

    // Clear old violations before re-validating
    if (taxonomyId) {
      await admin
        .from("taxonomy_violations")
        .delete()
        .eq("taxonomy_id", taxonomyId);
    }

    let activeTaxonomyId = taxonomyId;
    if (activeTaxonomyId) {
      await admin
        .from("dimension_taxonomies")
        .update({
          delimiter,
          delimiter_mode: delimiterMode,
          position_delimiters:
            delimiterMode === "position_specific"
              ? (positionDelimiters as unknown as Json)
              : null,
          expected_levels: expectedLevels,
          level_definitions: levelDefinitions as unknown as Json,
          violation_mode: violationMode,
          updated_at: new Date().toISOString(),
        })
        .eq("id", activeTaxonomyId);
    } else {
      const { data: inserted, error } = await admin
        .from("dimension_taxonomies")
        .insert({
          data_source_id: dataSourceId,
          column_name: columnName,
          delimiter,
          delimiter_mode: delimiterMode,
          position_delimiters:
            delimiterMode === "position_specific"
              ? (positionDelimiters as unknown as Json)
              : null,
          expected_levels: expectedLevels,
          level_definitions: levelDefinitions as unknown as Json,
          violation_mode: violationMode,
          owner_id: user.id,
        })
        .select()
        .single();

      if (error) throw error;
      activeTaxonomyId = inserted.id;
    }

    if (!isSafeIdentifier(columnName)) {
      return NextResponse.json(
        { error: "Invalid column name" },
        { status: 400 }
      );
    }

    // Verify the source belongs to this dataset and workspace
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

    // Fetch ALL source tables for this dataset so validation spans all files
    const { data: allSources } = await admin
      .from("data_sources")
      .select("table_name")
      .eq("dataset_id", source.dataset_id!);

    const datasetTables = (allSources ?? [])
      .map((s) => s.table_name)
      .filter((t): t is string => !!t);

    if (datasetTables.length === 0) {
      datasetTables.push(source.table_name);
    }

    // Query all dataset source tables and combine
    let allRows: Array<{ val: string }> = [];
    for (const tbl of datasetTables) {
      const rows = await executeAdminQuery(
        `SELECT "${columnName}" as val FROM "${tbl}" WHERE "${columnName}" IS NOT NULL`
      );
      allRows = allRows.concat(rows as Array<{ val: string }>);
    }

    const usePositionDelimiters =
      delimiterMode === "position_specific" &&
      positionDelimiters &&
      positionDelimiters.length > 0;

    // Validate each UNIQUE value, consolidating all issues per value into one entry
    const valueSet = new Map<string, number>(); // value -> count of occurrences
    for (const row of allRows) {
      valueSet.set(row.val, (valueSet.get(row.val) ?? 0) + 1);
    }

    let conformingValues = 0;
    const consolidatedViolations: Array<{
      value: string;
      occurrence_count: number;
      issues: string[];
    }> = [];

    for (const [val, count] of valueSet) {
      const segments = usePositionDelimiters
        ? splitWithPositionDelimiters(val, positionDelimiters!).map((s) => s.trim())
        : val.split(delimiter).map((s: string) => s.trim());

      const issues: string[] = [];

      if (expectedLevels > 0 && segments.length !== expectedLevels) {
        issues.push(`Expected ${expectedLevels} levels, got ${segments.length}`);
      }

      for (const def of levelDefinitions) {
        if (
          def.mode === "constrained" &&
          def.validValues.length > 0 &&
          segments[def.position] !== undefined
        ) {
          if (!def.validValues.includes(segments[def.position])) {
            issues.push(
              `Level ${def.position + 1} ("${def.label}"): "${segments[def.position]}" not in allowed values`
            );
          }
        }
      }

      if (issues.length > 0) {
        consolidatedViolations.push({
          value: val,
          occurrence_count: count,
          issues,
        });
      } else {
        conformingValues++;
      }
    }

    // Store violations: one row per unique value, with ALL issues in the detail
    if (consolidatedViolations.length > 0) {
      const batchSize = 500;
      for (let i = 0; i < consolidatedViolations.length; i += batchSize) {
        const batch = consolidatedViolations.slice(i, i + batchSize);
        await admin.from("taxonomy_violations").insert(
          batch.map((v) => ({
            taxonomy_id: activeTaxonomyId,
            owner_id: user.id,
            row_index: v.occurrence_count,
            column_value: v.value,
            violation_type: v.issues.length > 1 ? "multiple_issues" : (
              v.issues[0].startsWith("Expected") ? "level_count_mismatch" : "invalid_value"
            ),
            violation_detail: {
              message: v.issues.join(" | "),
              issues: v.issues,
              occurrence_count: v.occurrence_count,
            } as Json,
            status: "open",
          }))
        );
      }
    }

    const totalViolatingRows = consolidatedViolations.reduce(
      (sum, v) => sum + v.occurrence_count, 0
    );

    return NextResponse.json({
      taxonomy_id: activeTaxonomyId,
      total_rows: allRows.length,
      unique_values: valueSet.size,
      conforming_values: conformingValues,
      violation_count: consolidatedViolations.length,
      violating_rows: totalViolatingRows,
      violations_sample: consolidatedViolations.slice(0, 20).map((v) => ({
        value: v.value,
        occurrence_count: v.occurrence_count,
        issues: v.issues,
      })),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Taxonomy validation failed", details: message },
      { status: 500 }
    );
  }
}
