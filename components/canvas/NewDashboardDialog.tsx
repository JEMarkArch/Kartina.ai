"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Loader2, Layers, Database, FileSpreadsheet } from "lucide-react";

type Scope = "datalake" | "dataset" | "file";

interface DatasetOption {
  id: string;
  name: string;
  sources: { id: string; file_name: string }[];
}

interface NewDashboardDialogProps {
  userId: string;
  children: React.ReactNode;
}

const SCOPE_OPTIONS: { value: Scope; label: string; desc: string; icon: typeof Layers }[] = [
  {
    value: "datalake",
    label: "Data Lake",
    desc: "All datasets and joins combined",
    icon: Layers,
  },
  {
    value: "dataset",
    label: "Dataset",
    desc: "All files within a single dataset",
    icon: Database,
  },
  {
    value: "file",
    label: "File",
    desc: "A specific file within a dataset",
    icon: FileSpreadsheet,
  },
];

export default function NewDashboardDialog({
  userId,
  children,
}: NewDashboardDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [datasets, setDatasets] = useState<DatasetOption[]>([]);
  const [scope, setScope] = useState<Scope>("datalake");
  const [selectedDataset, setSelectedDataset] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [title, setTitle] = useState("Untitled Dashboard");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    supabase
      .from("datasets")
      .select("id, name, data_sources(id, file_name)")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data }: { data: unknown }) => {
        if (data) {
          const rows = data as { id: string; name: string; data_sources: { id: string; file_name: string }[] }[];
          const mapped = rows.map((d) => ({
            id: d.id,
            name: d.name,
            sources: (d.data_sources ?? []),
          }));
          setDatasets(mapped);
          if (mapped.length > 0 && !selectedDataset) {
            setSelectedDataset(mapped[0].id);
            if (mapped[0].sources.length > 0) {
              setSelectedSource(mapped[0].sources[0].id);
            }
          }
        }
      })
      .then(null, () => {});
  }, [open, userId, selectedDataset]);

  const currentDs = datasets.find((d) => d.id === selectedDataset);

  function handleDatasetChange(dsId: string) {
    setSelectedDataset(dsId);
    const ds = datasets.find((d) => d.id === dsId);
    setSelectedSource(ds?.sources[0]?.id ?? "");
  }

  const canCreate =
    scope === "datalake" ||
    (scope === "dataset" && !!selectedDataset) ||
    (scope === "file" && !!selectedDataset && !!selectedSource);

  async function handleCreate() {
    if (!canCreate) return;
    setCreating(true);
    try {
      const supabase = createClient();

      const insertRow: Record<string, unknown> = {
        owner_id: userId,
        title,
        layout: [] as unknown as Json,
        filters: [] as unknown as Json,
        is_public: false,
        scope,
      };

      if (scope === "dataset" || scope === "file") {
        insertRow.dataset_id = selectedDataset;
      }
      if (scope === "file") {
        insertRow.source_id = selectedSource;
      }

      const { data, error } = await supabase
        .from("dashboards")
        .insert(insertRow as any)
        .select("id")
        .single() as unknown as { data: { id: string } | null; error: { message: string } | null };

      if (data && !error) {
        setOpen(false);
        router.push(`/dashboards/${data.id}`);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create New Dashboard</DialogTitle>
          <DialogDescription>
            Choose a data scope and give your dashboard a name.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Title</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Dashboard title"
            />
          </div>

          {/* Scope selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Data Scope</label>
            <div className="grid grid-cols-3 gap-2">
              {SCOPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isActive = scope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setScope(opt.value)}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-center transition-colors ${
                      isActive
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[10px] leading-tight opacity-70">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dataset picker */}
          {(scope === "dataset" || scope === "file") && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Dataset</label>
              <Select
                value={selectedDataset}
                onChange={(e) => handleDatasetChange(e.target.value)}
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.sources.length} file{ds.sources.length !== 1 ? "s" : ""})
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* File picker */}
          {scope === "file" && currentDs && currentDs.sources.length > 0 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">File</label>
              <Select
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
              >
                {currentDs.sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.file_name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={!canCreate || creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Create
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
