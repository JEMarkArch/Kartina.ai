import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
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

  const { data: settings } = await admin
    .from("column_settings")
    .select("*")
    .eq("dataset_id", id);

  return NextResponse.json({ settings: settings ?? [] });
}

const VALID_AGGREGATIONS = ["sum", "max", "min", "avg", "count", "softmax"];
const VALID_FORMATS = ["date_only", "date_time"];
const VALID_LOCALES = ["us", "eu", "iso", "uk"];

export async function PUT(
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
    const { columnName, aggregation, displayFormat, formatLocale } = body as {
      columnName: string;
      aggregation?: string | null;
      displayFormat?: string | null;
      formatLocale?: string | null;
    };

    if (!columnName) {
      return NextResponse.json(
        { error: "columnName is required" },
        { status: 400 }
      );
    }

    if (aggregation && !VALID_AGGREGATIONS.includes(aggregation)) {
      return NextResponse.json(
        { error: "Invalid aggregation type" },
        { status: 400 }
      );
    }

    if (displayFormat && !VALID_FORMATS.includes(displayFormat)) {
      return NextResponse.json(
        { error: "Invalid display format" },
        { status: 400 }
      );
    }

    if (formatLocale && !VALID_LOCALES.includes(formatLocale)) {
      return NextResponse.json(
        { error: "Invalid format locale" },
        { status: 400 }
      );
    }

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

    const { data: existing } = await admin
      .from("column_settings")
      .select("id")
      .eq("dataset_id", id)
      .eq("column_name", columnName)
      .maybeSingle();

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (aggregation !== undefined) updates.aggregation = aggregation;
    if (displayFormat !== undefined) updates.display_format = displayFormat;
    if (formatLocale !== undefined) updates.format_locale = formatLocale;

    let setting;
    if (existing) {
      const { data, error } = await admin
        .from("column_settings")
        .update(updates)
        .eq("id", existing.id)
        .select()
        .single();
      if (error) throw error;
      setting = data;
    } else {
      const { data, error } = await admin
        .from("column_settings")
        .insert({
          dataset_id: id,
          column_name: columnName,
          owner_id: ctx.user.id,
          aggregation: aggregation ?? null,
          display_format: displayFormat ?? null,
          format_locale: formatLocale ?? "us",
        })
        .select()
        .single();
      if (error) throw error;
      setting = data;
    }

    return NextResponse.json({ setting });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to save column setting", details: message },
      { status: 500 }
    );
  }
}
