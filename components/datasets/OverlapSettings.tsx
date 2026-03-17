"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Layers, Loader2 } from "lucide-react";

interface OverlapSource {
  id: string;
  fileName: string;
  overlapOverride: "keep_all" | "latest_file" | null;
  ingestionStatus: string;
}

interface OverlapData {
  overlapMode: "keep_all" | "latest_file";
  sources: OverlapSource[];
}

type OverlapMode = "keep_all" | "latest_file";

export default function OverlapSettings({ datasetId }: { datasetId: string }) {
  const [data, setData] = useState<OverlapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchOverlap = useCallback(async () => {
    try {
      const res = await fetch(`/api/datasets/${datasetId}/overlap`);
      if (res.ok) setData(await res.json());
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [datasetId]);

  useEffect(() => {
    fetchOverlap();
  }, [fetchOverlap]);

  async function setMode(mode: OverlapMode) {
    if (!data || data.overlapMode === mode) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/overlap`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overlapMode: mode }),
      });
      if (res.ok) setData((prev) => (prev ? { ...prev, overlapMode: mode } : prev));
    } finally {
      setSaving(false);
    }
  }

  async function setSourceOverride(sourceId: string, override: OverlapMode | null) {
    setSaving(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/overlap`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, overlapOverride: override }),
      });
      if (res.ok) {
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            sources: prev.sources.map((s) =>
              s.id === sourceId ? { ...s, overlapOverride: override } : s
            ),
          };
        });
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const modes: { value: OverlapMode; label: string; description: string }[] = [
    {
      value: "keep_all",
      label: "Keep all data from all files",
      description:
        "Overlapping rows from different files are preserved. Use this when each file contains unique data.",
    },
    {
      value: "latest_file",
      label: "Latest file wins for overlapping data",
      description:
        "When rows overlap across files, only data from the most recently uploaded file is kept.",
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4" />
              File Overlap Rules
            </CardTitle>
            <CardDescription className="mt-1">
              Control how overlapping data is handled when multiple files share the same columns
            </CardDescription>
          </div>
          {saving && (
            <Badge variant="secondary" className="gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              Saving
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          {modes.map((mode) => {
            const isSelected = data.overlapMode === mode.value;
            return (
              <label
                key={mode.value}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/5 dark:bg-primary/10"
                    : "border-border hover:border-primary/40"
                }`}
              >
                <input
                  type="radio"
                  name="overlapMode"
                  value={mode.value}
                  checked={isSelected}
                  onChange={() => setMode(mode.value)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <div className="space-y-1">
                  <span className="text-sm font-medium">{mode.label}</span>
                  <p className="text-xs text-muted-foreground">{mode.description}</p>
                </div>
              </label>
            );
          })}
        </div>

        {data.sources.length > 1 && (
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-medium">Per-File Overrides</h4>
              <p className="text-xs text-muted-foreground">
                Optionally override the dataset default for individual files
              </p>
            </div>
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-3 py-2 text-left font-medium">File</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-left font-medium">Overlap Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((source) => (
                    <tr key={source.id} className="border-b last:border-0">
                      <td className="px-3 py-2 font-mono text-xs">{source.fileName}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            source.ingestionStatus === "ok"
                              ? "success"
                              : source.ingestionStatus === "schema_mismatch"
                                ? "destructive"
                                : "secondary"
                          }
                          className="text-[10px]"
                        >
                          {source.ingestionStatus}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={source.overlapOverride ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSourceOverride(
                              source.id,
                              val === "" ? null : (val as OverlapMode)
                            );
                          }}
                          className="h-8 w-48 text-xs"
                        >
                          <option value="">Use dataset default</option>
                          <option value="keep_all">Keep all</option>
                          <option value="latest_file">Latest file wins</option>
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
