import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await authenticateApiKey(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!auth.scopes.includes("dashboards:read")) {
    return NextResponse.json(
      { error: "Insufficient scope: dashboards:read required" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const perPage = Math.min(100, Math.max(1, parseInt(searchParams.get("per_page") ?? "20", 10)));
  const offset = (page - 1) * perPage;

  const admin = createAdminClient();

  const { data, error, count } = await admin
    .from("dashboards")
    .select("id, title, dataset_id, is_public, created_at, updated_at", { count: "exact" })
    .eq("workspace_id", auth.workspaceId)
    .order("updated_at", { ascending: false })
    .range(offset, offset + perPage - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    dashboards: data,
    pagination: { page, per_page: perPage, total: count ?? 0 },
  });
}
