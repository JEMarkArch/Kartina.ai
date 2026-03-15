import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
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

  const { data: dashboard } = await supabase
    .from("dashboards")
    .select(
      "*, widgets(*), datasets(*), data_sources:source_id(id, file_name, table_name, schema_meta)"
    )
    .eq("id", id)
    .single();

  if (!dashboard) notFound();

  const isOwner = user?.id === dashboard.owner_id;

  return (
    <DashboardPageClient
      dashboard={dashboard}
      userId={user?.id ?? ""}
      isOwner={isOwner}
    />
  );
}
