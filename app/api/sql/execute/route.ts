import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { executeQuery } from "@/lib/sql/query-executor";
import { validateQuery } from "@/lib/sql/query-validator";
import { generateCSV } from "@/lib/export/csv";
import { generateExcelBuffer } from "@/lib/export/excel";

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getClientContext();
    requireRole(ctx.role, "queries.write");
  } catch (err) {
    return handleClientError(err);
  }

  let body: { datasetId?: string; query: string; format?: "json" | "csv" | "xlsx" };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { query, format = "json" } = body;

  if (!query || typeof query !== "string") {
    return NextResponse.json(
      { error: "Query is required" },
      { status: 400 }
    );
  }

  const validation = validateQuery(query);
  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.error ?? "Invalid query" },
      { status: 400 }
    );
  }

  try {
    const { columns, rows } = await executeQuery(query, ctx.user.id);

    if (format === "csv") {
      const csv = generateCSV(columns, rows);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=export.csv",
        },
      });
    }

    if (format === "xlsx") {
      const buffer = generateExcelBuffer(columns, rows);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": "attachment; filename=export.xlsx",
        },
      });
    }

    return NextResponse.json({
      columns,
      rows,
      rowCount: rows.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Query execution failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
