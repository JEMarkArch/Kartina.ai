import { createAdminClient } from "@/lib/supabase/admin";
import DashboardCanvas from "@/components/canvas/DashboardCanvas";
import Link from "next/link";

interface Props {
  params: Promise<{ token: string }>;
}

export default async function SharedDashboardPage({ params }: Props) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: dashboard } = await admin
    .from("dashboards")
    .select("*, widgets(*), datasets(*)")
    .eq("share_token", token)
    .eq("is_public", true)
    .single() as unknown as {
      data: { id: string; title: string | null; owner_id: string; dataset_id: string | null; is_public: boolean | null; share_token: string | null; widgets: Record<string, unknown>[]; datasets: Record<string, unknown> | null; [key: string]: unknown } | null;
    };

  if (!dashboard) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
        <h1 className="text-xl font-semibold">Dashboard not found or is no longer shared</h1>
        <p className="text-muted-foreground">
          The link may have expired or the owner has stopped sharing this dashboard.
        </p>
      </div>
    );
  }

  const dataset = (dashboard.datasets as Record<string, unknown>) ?? null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-background px-4 py-3">
        <h1 className="text-lg font-semibold">{dashboard.title ?? "Untitled Dashboard"}</h1>
      </header>

      <main className="flex-1">
        <DashboardCanvas
          dashboard={{ ...dashboard, title: dashboard.title ?? "Untitled Dashboard" } as any}
          dataset={dataset}
          isOwner={false}
          standaloneViewer
        />
      </main>

      <footer className="border-t border-border px-4 py-2 text-center text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Built with Kartina.ai
        </Link>
      </footer>
    </div>
  );
}
