import { createClient } from "@/lib/supabase/server";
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
import { Database, Plus, Table, Calendar } from "lucide-react";
import UploadDialog from "@/components/upload/UploadDialog";

export default async function DatasetsPage() {
  const supabase = await createClient();

  const { data: datasets } = await supabase
    .from("datasets")
    .select("*, data_sources(count)")
    .order("created_at", { ascending: false });

  if (!datasets || datasets.length === 0) {
    return (
      <div className="container mx-auto py-8">
        <EmptyState
          icon={Database}
          title="No datasets yet"
          description="Upload your first dataset to get started"
          action={
            <UploadDialog>
              <Button>
                <Plus className="h-4 w-4" />
                Upload Dataset
              </Button>
            </UploadDialog>
          }
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Datasets</h1>
        <UploadDialog>
          <Button>
            <Plus className="h-4 w-4" />
            New Dataset
          </Button>
        </UploadDialog>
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
