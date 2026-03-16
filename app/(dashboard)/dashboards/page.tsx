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
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  LayoutDashboard,
  Plus,
  Calendar,
  BarChart3,
  Layers,
  Database,
  FileSpreadsheet,
  BookCheck,
} from "lucide-react";
import NewDashboardDialog from "@/components/canvas/NewDashboardDialog";
import type { ClientRole } from "@/lib/permissions";
import { canAccess } from "@/lib/permissions";

const SCOPE_META: Record<string, { label: string; icon: typeof Layers; color: string }> = {
  datalake: { label: "Data Lake", icon: Layers, color: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300" },
  dataset: { label: "Dataset", icon: Database, color: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
  file: { label: "File", icon: FileSpreadsheet, color: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" },
};

export default async function DashboardsPage() {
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

  const canWrite = canAccess(role, "dashboards.write");
  const canSeeAll = canAccess(role, "dashboards.readAll");

  let query = admin
    .from("dashboards")
    .select("*, datasets(name), data_sources:source_id(file_name), widgets(count)")
    .order("created_at", { ascending: false });

  if (clientId) {
    query = query.eq("workspace_id", clientId);
  }

  if (!canSeeAll) {
    query = query.eq("is_published", true);
  }

  const { data: dashboards } = await query;

  if (!dashboards || dashboards.length === 0) {
    return (
      <div className="container mx-auto py-8">
        <EmptyState
          icon={LayoutDashboard}
          title="No dashboards yet"
          description={canWrite ? "Create your first dashboard to visualize your data" : "No published dashboards available yet"}
          action={
            canWrite ? (
              <NewDashboardDialog userId={user.id}>
                <Button>
                  <Plus className="h-4 w-4" />
                  New Dashboard
                </Button>
              </NewDashboardDialog>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboards</h1>
        {canWrite && (
          <NewDashboardDialog userId={user.id}>
            <Button>
              <Plus className="h-4 w-4" />
              New Dashboard
            </Button>
          </NewDashboardDialog>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dashboards.map((dashboard: {
          id: string;
          title: string;
          owner_id: string;
          scope?: string;
          is_published?: boolean;
          updated_at?: string;
          created_at: string;
          datasets?: { name: string } | null;
          data_sources?: { file_name: string } | null;
          widgets?: { count: number }[] | null;
        }) => {
          const scope = dashboard.scope ?? "dataset";
          const scopeMeta = SCOPE_META[scope] ?? SCOPE_META.dataset;
          const ScopeIcon = scopeMeta.icon;

          let contextLabel = "Data Lake";
          if (scope === "dataset") {
            contextLabel = dashboard.datasets?.name ?? "Unknown dataset";
          } else if (scope === "file") {
            const dsName = dashboard.datasets?.name ?? "";
            const fileName = dashboard.data_sources?.file_name ?? "";
            contextLabel = fileName ? `${dsName} / ${fileName}` : dsName || "Unknown file";
          }

          const widgetCount = dashboard.widgets?.[0]?.count ?? 0;
          const editedAt = new Date(
            dashboard.updated_at ?? dashboard.created_at
          ).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          });

          return (
            <Link key={dashboard.id} href={`/dashboards/${dashboard.id}`}>
              <Card className="transition-shadow hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <CardTitle className="text-base">
                      {dashboard.title}
                    </CardTitle>
                    <div className="flex items-center gap-1.5">
                      {dashboard.is_published && (
                        <Badge variant="default" className="gap-1 text-[10px]">
                          <BookCheck className="h-3 w-3" />
                          Published
                        </Badge>
                      )}
                      <Badge variant="secondary">
                        <BarChart3 className="mr-1 h-3 w-3" />
                        {widgetCount} widget{widgetCount !== 1 ? "s" : ""}
                      </Badge>
                    </div>
                  </div>
                  <CardDescription className="flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${scopeMeta.color}`}>
                      <ScopeIcon className="h-3 w-3" />
                      {scopeMeta.label}
                    </span>
                    <span className="truncate">{contextLabel}</span>
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="h-3 w-3" />
                    Last edited {editedAt}
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
