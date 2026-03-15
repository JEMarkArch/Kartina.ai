import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery, executeAdminSql } from "@/lib/sql/admin-query";

interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

interface TaxonomyRequest {
  dataSourceId: string;
  columnName: string;
  taxonomyId?: string;
  delimiter: string;
  expectedLevels: number;
  levelDefinitions: LevelDefinition[];
  violationMode: "flag" | "exclude" | "include_only";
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
    const body: TaxonomyRequest = await request.json();
    const {
      dataSourceId,
      columnName,
      taxonomyId,
      delimiter,
      expectedLevels,
      levelDefinitions,
      violationMode,
    } = body;

    const admin = createAdminClient();

    let activeTaxonomyId = taxonomyId;
    if (activeTaxonomyId) {
      await admin
        .from("dimension_taxonomies")
        .update({
          delimiter,
          expected_levels: expectedLevels,
          level_definitions: levelDefinitions,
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
          expected_levels: expectedLevels,
          level_definitions: levelDefinitions,
          violation_mode: violationMode,
          owner_id: user.id,
        })
        .select()
        .single();

      if (error) throw error;
      activeTaxonomyId = inserted.id;
    }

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

    const rows = await executeAdminQuery(
      `SELECT id, "${columnName}" as val FROM "${source.table_name}" WHERE "${columnName}" IS NOT NULL`
    );

    let conformingCount = 0;
    const violations: Array<{
      row_index: number;
      type: string;
      value: string;
      details: string;
    }> = [];

    const typedRows = rows as Array<{ id: string; val: string }>;
    for (let rowIdx = 0; rowIdx < typedRows.length; rowIdx++) {
      const row = typedRows[rowIdx];
      const segments = row.val.split(delimiter).map((s: string) => s.trim());
      let isConforming = true;

      if (expectedLevels > 0 && segments.length !== expectedLevels) {
        isConforming = false;
        violations.push({
          row_index: rowIdx,
          type: "level_count_mismatch",
          value: row.val,
          details: `Expected ${expectedLevels} levels, got ${segments.length}`,
        });
      }

      for (const def of levelDefinitions) {
        if (
          def.mode === "constrained" &&
          def.validValues.length > 0 &&
          segments[def.position] !== undefined
        ) {
          if (!def.validValues.includes(segments[def.position])) {
            isConforming = false;
            violations.push({
              row_index: rowIdx,
              type: "invalid_value",
              value: row.val,
              details: `Level ${def.position} ("${def.label}"): "${segments[def.position]}" not in allowed values`,
            });
          }
        }
      }

      if (isConforming) conformingCount++;
    }

    if (violations.length > 0) {
      const batchSize = 500;
      for (let i = 0; i < violations.length; i += batchSize) {
        const batch = violations.slice(i, i + batchSize);
        await admin.from("taxonomy_violations").insert(
          batch.map((v) => ({
            taxonomy_id: activeTaxonomyId,
            owner_id: user.id,
            row_index: v.row_index,
            column_value: v.value,
            violation_type: v.type,
            violation_detail: { message: v.details },
          }))
        );
      }
    }

    const violationsByType = violations.reduce(
      (acc, v) => {
        acc[v.type] = (acc[v.type] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    );

    return NextResponse.json({
      taxonomy_id: activeTaxonomyId,
      total_rows: (rows as unknown[]).length,
      conforming_count: conformingCount,
      violation_count: violations.length,
      violations_by_type: violationsByType,
      violations_sample: violations.slice(0, 20),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Taxonomy validation failed", details: message },
      { status: 500 }
    );
  }
}
