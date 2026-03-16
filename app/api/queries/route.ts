import { NextResponse } from "next/server";
import { getClientContext, handleClientError } from "@/lib/client-context";
import { requireRole } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "queries.read");

    const { searchParams } = new URL(request.url);
    const datasetId = searchParams.get("datasetId");
    const tags = searchParams.get("tags");
    const search = searchParams.get("search");

    const admin = createAdminClient();

    let query = admin
      .from("saved_queries")
      .select("*, datasets(name)")
      .eq("workspace_id", ctx.clientId)
      .order("updated_at", { ascending: false });

    if (datasetId) {
      query = query.eq("dataset_id", datasetId);
    }

    if (tags) {
      const tagList = tags.split(",").map((t) => t.trim());
      query = query.contains("tags", tagList);
    }

    if (search) {
      query = query.or(
        `name.ilike.%${search}%,description.ilike.%${search}%`
      );
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ queries: data });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "queries.write");

    const body = await request.json();
    const { name, description, sql_text, dataset_id, tags } = body;

    if (!name?.trim() || !sql_text?.trim()) {
      return NextResponse.json(
        { error: "Name and SQL are required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data, error } = await admin
      .from("saved_queries")
      .insert({
        owner_id: ctx.user.id,
        workspace_id: ctx.clientId,
        name: name.trim(),
        description: description?.trim() || null,
        sql_text: sql_text.trim(),
        dataset_id: dataset_id || null,
        tags: tags || [],
        usage_count: 0,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ query: data }, { status: 201 });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "queries.write");

    const body = await request.json();
    const { id, ...updates } = body;

    if (!id) {
      return NextResponse.json({ error: "Query ID is required" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data, error } = await admin
      .from("saved_queries")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", ctx.clientId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ query: data });
  } catch (err) {
    return handleClientError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getClientContext();
    requireRole(ctx.role, "queries.write");

    const { id } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "Query ID is required" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { error } = await admin
      .from("saved_queries")
      .delete()
      .eq("id", id)
      .eq("workspace_id", ctx.clientId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleClientError(err);
  }
}
