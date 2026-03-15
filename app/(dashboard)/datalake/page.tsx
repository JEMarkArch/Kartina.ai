import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DataLakeView from "@/components/datalake/DataLakeView";

export default async function DataLakePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return (
    <div className="container mx-auto py-8">
      <DataLakeView userId={user.id} />
    </div>
  );
}
