import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminSql } from "@/lib/sql/admin-query";
import { isSafeIdentifier } from "@/lib/utils";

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
  const admin = createAdminClient();

  const { data: dataset } = await admin
    .from("datasets")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", ctx.clientId)
    .single();

  if (!dataset) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: sources } = await admin
    .from("data_sources")
    .select("id")
    .eq("dataset_id", id);

  const sourceIds = (sources ?? []).map((s) => s.id);
  if (sourceIds.length === 0) {
    return NextResponse.json({ groups: [] });
  }

  const { data: taxonomies } = await admin
    .from("dimension_taxonomies")
    .select("*")
    .in("data_source_id", sourceIds);

  if (!taxonomies || taxonomies.length === 0) {
    return NextResponse.json({ groups: [] });
  }

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get("page") ?? "1");
  const perPage = parseInt(url.searchParams.get("per_page") ?? "50");
  const offset = (page - 1) * perPage;

  const groups = [];
  for (const tax of taxonomies) {
    const { data: violations, count } = await admin
      .from("taxonomy_violations")
      .select("*", { count: "exact" })
      .eq("taxonomy_id", tax.id)
      .eq("status", "open")
      .order("row_index", { ascending: true })
      .range(offset, offset + perPage - 1);

    groups.push({
      taxonomy: tax,
      violations: violations ?? [],
      total_violations: count ?? 0,
    });
  }

  return NextResponse.json({ groups, page, per_page: perPage });
}

export async function PATCH(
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
    const body = await request.json();
    const { violationId, correctedValue } = body as {
      violationId: string;
      correctedValue: string;
    };

    if (!violationId || correctedValue === undefined) {
      return NextResponse.json(
        { error: "violationId and correctedValue are required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: violation } = await admin
      .from("taxonomy_violations")
      .select("*, dimension_taxonomies!inner(data_source_id, column_name)")
      .eq("id", violationId)
      .single();

    if (!violation) {
      return NextResponse.json(
        { error: "Violation not found" },
        { status: 404 }
      );
    }

    const taxonomy = violation.dimension_taxonomies as unknown as {
      data_source_id: string;
      column_name: string;
    };

    const { data: source } = await admin
      .from("data_sources")
      .select("table_name, dataset_id")
      .eq("id", taxonomy.data_source_id)
      .single();

    if (!source?.table_name) {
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

    const colName = taxonomy.column_name;
    if (!isSafeIdentifier(colName)) {
      return NextResponse.json(
        { error: "Invalid column name" },
        { status: 400 }
      );
    }

    // Update the value across ALL source tables in this dataset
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

    const escapedValue = correctedValue.replace(/'/g, "''");
    const escapedOld = (violation.column_value ?? "").replace(/'/g, "''");

    for (const tbl of datasetTables) {
      try {
        await executeAdminSql(
          `UPDATE "${tbl}" SET "${colName}" = '${escapedValue}' WHERE "${colName}" = '${escapedOld}'`
        );
      } catch {
        // Table might not have this column; skip
      }
    }

    await admin
      .from("taxonomy_violations")
      .update({
        corrected_value: correctedValue,
        status: "corrected",
      })
      .eq("id", violationId);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Correction failed", details: message },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
    const body = await request.json();
    const { violationId } = body as { violationId: string };

    if (!violationId) {
      return NextResponse.json(
        { error: "violationId is required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    await admin
      .from("taxonomy_violations")
      .update({ status: "dismissed" })
      .eq("id", violationId);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Dismiss failed", details: message },
      { status: 500 }
    );
  }
}
