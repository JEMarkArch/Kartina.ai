import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { executeAdminQuery } from "@/lib/sql/admin-query";

export async function GET(
  _request: Request,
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
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("calculated_columns")
    .select("*")
    .eq("dataset_id", id)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ columns: data });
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
  const body = await request.json();
  const { name, expression, preview } = body;

  if (!expression?.trim()) {
    return NextResponse.json(
      { error: "Expression is required" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const viewName = `dv_${id.replace(/-/g, "").slice(0, 12)}`;

  try {
    if (preview) {
      const previewSql = `SELECT *, (${expression}) AS _calc_preview FROM "${viewName}" LIMIT 10`;
      const rows = await executeAdminQuery(previewSql);

      if (!Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({
          previewRows: [],
          previewColumns: [],
          inferredType: "unknown",
        });
      }

      const previewColumns = Object.keys(rows[0]);
      const sampleVal = rows[0]._calc_preview;
      const inferredType = inferType(sampleVal);

      return NextResponse.json({
        previewRows: rows,
        previewColumns,
        inferredType,
      });
    }

    if (!name?.trim()) {
      return NextResponse.json(
        { error: "Name is required" },
        { status: 400 }
      );
    }

    const validationSql = `SELECT (${expression}) AS _test FROM "${viewName}" LIMIT 1`;
    const testRows = await executeAdminQuery(validationSql);
    const inferredType = Array.isArray(testRows) && testRows.length > 0
      ? inferType(testRows[0]._test)
      : "text";

    const { data: record, error: insertError } = await admin
      .from("calculated_columns")
      .insert({
        dataset_id: id,
        owner_id: user.id,
        name: name.trim(),
        expression: expression.trim(),
        data_type: inferredType,
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: insertError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ column: record });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Invalid SQL expression", details: message },
      { status: 400 }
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

  const { id } = await params;
  const { columnId } = await request.json();

  if (!columnId) {
    return NextResponse.json(
      { error: "columnId is required" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { error } = await admin
    .from("calculated_columns")
    .delete()
    .eq("id", columnId)
    .eq("dataset_id", id)
    .eq("owner_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

function inferType(value: unknown): string {
  if (value === null || value === undefined) return "text";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "numeric";
  if (typeof value === "boolean") return "boolean";
  if (value instanceof Date) return "timestamp";
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "date";
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return "timestamp";
    if (!isNaN(Number(value)) && value.trim() !== "") return "numeric";
  }
  return "text";
}
