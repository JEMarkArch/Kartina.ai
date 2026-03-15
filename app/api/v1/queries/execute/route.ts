import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { executeQuery } from "@/lib/sql/query-executor";
import { validateQuery } from "@/lib/sql/query-validator";

export async function POST(request: Request) {
  const auth = await authenticateApiKey(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!auth.scopes.includes("queries:execute")) {
    return NextResponse.json(
      { error: "Insufficient scope: queries:execute required" },
      { status: 403 }
    );
  }

  let body: { query: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { query } = body;

  if (!query || typeof query !== "string") {
    return NextResponse.json(
      { error: "query (string) is required" },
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
    const { columns, rows, rowCount } = await executeQuery(query, auth.userId);
    return NextResponse.json({ columns, rows, rowCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Query execution failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
