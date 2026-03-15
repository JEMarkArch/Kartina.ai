import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { parseFile } from "@/lib/parsers";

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

  const { id: datasetId } = await params;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const mode = (formData.get("mode") as string) ?? "replace";

    if (!file) {
      return NextResponse.json({ error: "Missing file" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data: sources } = await admin
      .from("data_sources")
      .select("id, table_name, schema_meta")
      .eq("dataset_id", datasetId)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1);

    const source = sources?.[0];
    if (!source?.table_name) {
      return NextResponse.json(
        { error: "No data source found for this dataset" },
        { status: 404 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseFile({ buffer, name: file.name });
    const { headers, rows } = parsed;

    if (mode === "replace") {
      await executeAdminSql(`TRUNCATE TABLE "${source.table_name}"`);
    }

    const safeHeaders = headers.map((h: string) => h.replace(/[^a-zA-Z0-9_]/g, "_"));

    const batchSize = 500;
    let insertedCount = 0;
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const colNames = safeHeaders.map((h: string) => `"${h}"`).join(", ");
      const valueClauses = batch
        .map((row: unknown[]) => {
          const vals = row.map((v: unknown) => {
            if (v === null || v === undefined) return "NULL";
            if (typeof v === "number") return String(v);
            return `'${String(v).replace(/'/g, "''")}'`;
          });
          return `(gen_random_uuid(), '${user.id}', ${vals.join(", ")})`;
        })
        .join(",\n");

      await executeAdminSql(
        `INSERT INTO "${source.table_name}" (id, owner_id, ${colNames}) VALUES ${valueClauses}`
      );
      insertedCount += batch.length;
    }

    const schemaMeta = headers.map((h: string, idx: number) => {
      const colValues = rows.map((r: unknown[]) => r[idx]);
      const nonNull = colValues.filter((v: unknown) => v != null && v !== "");
      const unique = new Set(nonNull.map(String));
      return {
        name: safeHeaders[idx],
        original_name: h,
        type: "text",
        distinct_count: unique.size,
        sample_values: [...unique].slice(0, 5),
      };
    });

    await admin
      .from("data_sources")
      .update({
        schema_meta: schemaMeta,
        row_count: mode === "replace" ? rows.length : (source as Record<string, unknown>).row_count as number + rows.length,
        last_updated_at: new Date().toISOString(),
      })
      .eq("id", source.id);

    return NextResponse.json({
      success: true,
      mode,
      rows_processed: insertedCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Update failed", details: message },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

  const { id: datasetId } = await params;

  try {
    const body = await request.json();
    const { sourceId } = body as { sourceId: string };

    if (!sourceId) {
      return NextResponse.json({ error: "Missing sourceId" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { checkOnly } = body as { sourceId: string; checkOnly?: boolean };

    const { data: source } = await admin
      .from("data_sources")
      .select("id, table_name, storage_path")
      .eq("id", sourceId)
      .eq("dataset_id", datasetId)
      .eq("owner_id", user.id)
      .single();

    if (!source) {
      return NextResponse.json({ error: "Source not found" }, { status: 404 });
    }

    // Check how many sources remain in this dataset
    const { data: allSources } = await admin
      .from("data_sources")
      .select("id")
      .eq("dataset_id", datasetId);

    const isLastSource = !allSources || allSources.length <= 1;
    const remainingSources = (allSources ?? []).filter((s) => s.id !== sourceId);
    const replacementSourceId = remainingSources[0]?.id ?? null;

    // Find any column_links that reference this source directly
    const { data: affectedLinks } = await admin
      .from("column_links")
      .select("id, source_a_id, source_b_id, source_a_col, source_b_col, link_type")
      .or(`source_a_id.eq.${sourceId},source_b_id.eq.${sourceId}`);

    const hasAffectedLinks = (affectedLinks?.length ?? 0) > 0;
    const willDeleteJoins = isLastSource && hasAffectedLinks;
    const willReassignJoins = !isLastSource && hasAffectedLinks && replacementSourceId;
    const joinCount = willDeleteJoins ? (affectedLinks?.length ?? 0) : 0;

    // Check-only mode: return join info without deleting
    if (checkOnly) {
      return NextResponse.json({
        joinCount,
        isLastSource,
        willReassign: !!willReassignJoins,
        joins: willDeleteJoins
          ? (affectedLinks ?? []).map((l) => ({
              id: l.id,
              sourceACol: l.source_a_col,
              sourceBCol: l.source_b_col,
              linkType: l.link_type,
            }))
          : [],
      });
    }

    // If last source, delete all column_links
    if (willDeleteJoins) {
      await admin
        .from("column_links")
        .delete()
        .or(`source_a_id.eq.${sourceId},source_b_id.eq.${sourceId}`);
    }

    // If NOT last source but joins reference this source, reassign to a remaining source
    if (willReassignJoins && replacementSourceId) {
      // Also fetch excluded_columns so we can remap those too
      const { data: fullLinks } = await admin
        .from("column_links")
        .select("id, source_a_id, source_b_id, excluded_columns")
        .or(`source_a_id.eq.${sourceId},source_b_id.eq.${sourceId}`);

      for (const link of fullLinks ?? []) {
        const updates: Record<string, unknown> = {};
        if (link.source_a_id === sourceId) updates.source_a_id = replacementSourceId;
        if (link.source_b_id === sourceId) updates.source_b_id = replacementSourceId;

        // Remap excluded_columns entries that reference the deleted source
        const excl = (link.excluded_columns ?? []) as { source_id: string; column: string }[];
        if (excl.some((e) => e.source_id === sourceId)) {
          updates.excluded_columns = excl.map((e) =>
            e.source_id === sourceId ? { ...e, source_id: replacementSourceId } : e
          );
        }

        if (Object.keys(updates).length > 0) {
          await admin
            .from("column_links")
            .update(updates)
            .eq("id", link.id);
        }
      }
    }

    if (source.table_name) {
      try {
        await executeAdminSql(`DROP TABLE IF EXISTS "${source.table_name}"`);
      } catch {
        // table may already be gone
      }
    }

    if (source.storage_path) {
      await admin.storage.from("datasets").remove([source.storage_path]);
    }

    await admin.from("data_sources").delete().eq("id", source.id);

    const { data: remaining } = await admin
      .from("data_sources")
      .select("id")
      .eq("dataset_id", datasetId);

    let datasetDeleted = false;
    if (!remaining || remaining.length === 0) {
      await admin.from("datasets").delete().eq("id", datasetId);
      datasetDeleted = true;
    }

    return NextResponse.json({
      success: true,
      deleted: source.id,
      datasetDeleted,
      joinsRemoved: joinCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Delete failed", details: message },
      { status: 500 }
    );
  }
}
