import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();

    const { data: expired } = await admin
      .from("query_cache")
      .select("id")
      .lt("expires_at", new Date().toISOString());

    const count = expired?.length ?? 0;

    if (count > 0) {
      const ids = expired!.map((row: { id: string }) => row.id);
      await admin.from("query_cache").delete().in("id", ids);
    }

    return NextResponse.json({
      success: true,
      deleted: count,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Cache cleanup failed", details: message },
      { status: 500 }
    );
  }
}
