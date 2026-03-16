import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import { Database, Plus, Table, Calendar } from "lucide-react";
import UploadDialog from "@/components/upload/UploadDialog";
import { canAccess } from "@/lib/permissions";
import type { ClientRole } from "@/lib/permissions";

export default async function DatasetsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const clientId = await resolveClientId(user.id);
  if (!clientId) redirect("/login");

  const admin = createAdminClient();

  let role: ClientRole = "viewer";
  const { data: membership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", clientId)
    .eq("user_id", user.id)
    .single();
  if (membership) role = membership.role as ClientRole;

  if (!canAccess(role, "datasets.read")) {
    redirect("/chat");
  }

  const canWrite = canAccess(role, "datasets.write");

  let query = admin
    .from("datasets")
    .select("*, data_sources(count)")
    .order("created_at", { ascending: false });

  if (clientId) {
    query = query.eq("workspace_id", clientId);
  }

  const { data: datasets } = await query;

  if (!datasets || datasets.length === 0) {
    return (
      <div className="container mx-auto py-8">
        <EmptyState
          icon={Database}
          title="No datasets yet"
          description={canWrite ? "Upload your first dataset to get started" : "No datasets available in this client"}
          action={
            canWrite ? (
              <UploadDialog>
                <Button>
                  <Plus className="h-4 w-4" />
                  Upload Dataset
                </Button>
              </UploadDialog>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Datasets</h1>
        {canWrite && (
          <UploadDialog>
            <Button>
              <Plus className="h-4 w-4" />
              New Dataset
            </Button>
          </UploadDialog>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {datasets.map((dataset: { id: string; name: string; created_at: string; data_sources?: { count: number }[] | null }) => {
          const sourceCount = dataset.data_sources?.[0]?.count ?? 0;
          const createdAt = new Date(dataset.created_at).toLocaleDateString(
            undefined,
            { year: "numeric", month: "short", day: "numeric" }
          );

          return (
            <Link key={dataset.id} href={`/datasets/${dataset.id}`}>
              <Card className="transition-shadow hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <CardTitle className="text-base">{dataset.name}</CardTitle>
                    <Badge variant="secondary">
                      <Table className="mr-1 h-3 w-3" />
                      {sourceCount} source{sourceCount !== 1 ? "s" : ""}
                    </Badge>
                  </div>
                  <CardDescription className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {createdAt}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
