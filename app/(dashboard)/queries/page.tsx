import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import { Code, Plus, Search, Clock, Play } from "lucide-react";

export default async function QueriesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; dataset?: string; tag?: string }>;
}) {
  const resolvedParams = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const clientId = await resolveClientId(user.id);
  if (!clientId) redirect("/login");

  const admin = createAdminClient();
  const { data: membership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", clientId)
    .eq("user_id", user.id)
    .single();

  const role = (membership?.role ?? "viewer") as ClientRole;
  if (!canAccess(role, "queries.read")) redirect("/chat");

  const canWrite = canAccess(role, "queries.write");

  let query = admin
    .from("saved_queries")
    .select("*, datasets(name)")
    .eq("workspace_id", clientId)
    .order("updated_at", { ascending: false });

  if (resolvedParams.search) {
    query = query.or(
      `name.ilike.%${resolvedParams.search}%,description.ilike.%${resolvedParams.search}%`
    );
  }

  if (resolvedParams.dataset) {
    query = query.eq("dataset_id", resolvedParams.dataset);
  }

  if (resolvedParams.tag) {
    query = query.contains("tags", [resolvedParams.tag]);
  }

  const { data: queries } = await query;
  const { data: datasets } = await admin
    .from("datasets")
    .select("id, name")
    .eq("workspace_id", clientId)
    .order("name");

  const allTags = Array.from(
    new Set((queries || []).flatMap((q: { tags?: string[] }) => q.tags || []))
  ).sort();

  if (!queries || queries.length === 0) {
    return (
      <div className="container mx-auto py-8">
        <EmptyState
          icon={Code}
          title="No saved queries"
          description="Save frequently used queries for quick access"
          action={
            canWrite ? (
              <Link href="/chat">
                <Button>
                  <Plus className="h-4 w-4" />
                  New Query
                </Button>
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Saved Queries</h1>
        {canWrite && (
          <Link href="/chat">
            <Button>
              <Plus className="h-4 w-4" />
              New Query
            </Button>
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form className="relative flex-1" action="/queries" method="GET">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="search"
            placeholder="Search queries..."
            defaultValue={resolvedParams.search || ""}
            className="pl-9"
          />
          {resolvedParams.dataset && (
            <input type="hidden" name="dataset" value={resolvedParams.dataset} />
          )}
        </form>

        {(datasets || []).length > 0 && (
          <form action="/queries" method="GET">
            {resolvedParams.search && (
              <input type="hidden" name="search" value={resolvedParams.search} />
            )}
            <select
              name="dataset"
              defaultValue={resolvedParams.dataset || ""}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="">All datasets</option>
              {(datasets || []).map((d: { id: string; name: string }) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </form>
        )}

        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {allTags.map((tag: string) => (
              <Link
                key={tag}
                href={`/queries?tag=${encodeURIComponent(tag)}${resolvedParams.search ? `&search=${resolvedParams.search}` : ""}`}
              >
                <Badge
                  variant={resolvedParams.tag === tag ? "default" : "secondary"}
                  className="cursor-pointer"
                >
                  {tag}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {queries.map((q: { id: string; name: string; description?: string; sql_text?: string; tags?: string[]; last_used_at?: string; usage_count?: number; datasets?: { name: string } | null }) => {
          const sqlPreview = q.sql_text
            ? q.sql_text.split("\n").slice(0, 2).join("\n")
            : "";
          const lastUsed = q.last_used_at
            ? new Date(q.last_used_at).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })
            : "Never";

          return (
            <Link key={q.id} href={`/queries/${q.id}`}>
              <Card className="transition-shadow hover:shadow-md">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{q.name}</CardTitle>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Play className="h-3 w-3" />
                      {q.usage_count || 0}
                    </div>
                  </div>
                  {q.description && (
                    <CardDescription className="line-clamp-2 text-xs">
                      {q.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {sqlPreview && (
                    <pre className="line-clamp-2 rounded bg-muted px-2 py-1 font-mono text-xs">
                      {sqlPreview}
                    </pre>
                  )}
                  <div className="flex items-center justify-between">
                    <div className="flex flex-wrap gap-1">
                      {(q.tags || []).slice(0, 3).map((tag: string) => (
                        <Badge key={tag} variant="secondary" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {lastUsed}
                    </span>
                  </div>
                  {q.datasets?.name && (
                    <p className="text-xs text-muted-foreground">
                      {q.datasets.name}
                    </p>
                  )}
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
