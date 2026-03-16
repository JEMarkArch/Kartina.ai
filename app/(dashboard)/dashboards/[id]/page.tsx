import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveClientId } from "@/lib/client-context";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import DashboardPageClient from "./DashboardPageClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function DashboardPage({ params }: Props) {
  const { id } = await params;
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

  const { data: dashboard } = await admin
    .from("dashboards")
    .select(
      "*, widgets(*), datasets(*), data_sources:source_id(id, file_name, table_name, schema_meta)"
    )
    .eq("id", id)
    .eq("workspace_id", clientId)
    .single() as unknown as {
      data: { id: string; owner_id: string; title: string | null; dataset_id: string | null; scope: string | null; source_id: string | null; is_published: boolean; widgets: Record<string, unknown>[]; datasets: Record<string, unknown> | null; [key: string]: unknown } | null;
    };

  if (!dashboard) notFound();

  if (!canAccess(role, "dashboards.readAll") && !dashboard.is_published) {
    notFound();
  }

  const isOwner = user.id === dashboard.owner_id || role === "admin";

  return (
    <DashboardPageClient
      dashboard={{ ...dashboard, title: dashboard.title ?? "Untitled Dashboard", scope: dashboard.scope ?? undefined, source_id: dashboard.source_id ?? undefined } as any}
      userId={user.id}
      isOwner={isOwner}
    />
  );
}
