import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess, type ClientRole } from "@/lib/permissions";
import { resolveClientId } from "@/lib/client-context";
import { redirect } from "next/navigation";
import DataLakeView from "@/components/datalake/DataLakeView";

export default async function DataLakePage() {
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
  if (!canAccess(role, "datasets.read")) redirect("/chat");

  return (
    <div className="container mx-auto py-8">
      <DataLakeView userId={user.id} />
    </div>
  );
}
