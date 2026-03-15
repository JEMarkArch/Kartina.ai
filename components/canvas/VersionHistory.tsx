"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  X,
  RotateCcw,
  GitCompare,
  Clock,
  ChevronRight,
  Loader2,
  Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Version {
  id: string;
  version_number: number;
  snapshot: Record<string, unknown>;
  change_summary: string | null;
  created_at: string;
  owner_id: string;
}

interface VersionHistoryProps {
  dashboardId: string;
  currentVersion?: number;
}

export default function VersionHistory({
  dashboardId,
  currentVersion,
}: VersionHistoryProps) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [previewVersion, setPreviewVersion] = useState<Version | null>(null);

  const fetchVersions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboards/${dashboardId}/versions`);
      if (res.ok) {
        const data = await res.json();
        setVersions(data.versions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [dashboardId]);

  useEffect(() => {
    if (open) fetchVersions();
  }, [open, fetchVersions]);

  async function handleRestore(version: Version) {
    setRestoring(version.id);
    try {
      await fetch(`/api/dashboards/${dashboardId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          snapshot: version.snapshot,
          changeSummary: `Restored to v${version.version_number}`,
        }),
      });
      window.location.reload();
    } finally {
      setRestoring(null);
    }
  }

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Clock className="h-4 w-4" />
        History
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => {
              setOpen(false);
              setPreviewVersion(null);
            }}
          />

          {previewVersion && (
            <div className="relative z-10 flex flex-1 items-center justify-center p-8">
              <div className="w-full max-w-4xl rounded-lg border border-border bg-background p-6 shadow-xl">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">
                    Preview — v{previewVersion.version_number}
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPreviewVersion(null)}
                  >
                    Close Preview
                  </Button>
                </div>
                <div className="max-h-[70vh] overflow-auto rounded border border-border bg-muted/50 p-4">
                  <pre className="text-xs">
                    {JSON.stringify(previewVersion.snapshot, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          <div className="relative z-10 flex h-full w-96 flex-col border-l border-border bg-background shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-base font-semibold">Version History</h2>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setOpen(false);
                  setPreviewVersion(null);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : versions.length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                  No versions saved yet.
                </div>
              ) : (
                <div className="relative px-4 py-3">
                  <div className="absolute bottom-0 left-8 top-0 w-px bg-border" />

                  {versions.map((v) => {
                    const isCurrent =
                      currentVersion !== undefined &&
                      v.version_number === currentVersion;

                    return (
                      <div key={v.id} className="relative mb-4 pl-8">
                        <div
                          className={cn(
                            "absolute left-[26px] top-2 h-3 w-3 rounded-full border-2",
                            isCurrent
                              ? "border-primary bg-primary"
                              : "border-muted-foreground/40 bg-background"
                          )}
                        />

                        <div className="rounded-lg border border-border p-3 transition-colors hover:bg-muted/50">
                          <div className="mb-1 flex items-center gap-2">
                            <span className="text-sm font-medium">
                              v{v.version_number}
                            </span>
                            {isCurrent && (
                              <Badge variant="secondary" className="text-xs">
                                Current
                              </Badge>
                            )}
                          </div>

                          <p className="mb-1 text-xs text-muted-foreground">
                            {formatDate(v.created_at)}
                          </p>

                          {v.change_summary && (
                            <p className="mb-2 text-sm">
                              {v.change_summary}
                            </p>
                          )}

                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => setPreviewVersion(v)}
                            >
                              <Eye className="mr-1 h-3 w-3" />
                              Preview
                            </Button>

                            {!isCurrent && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => handleRestore(v)}
                                disabled={restoring === v.id}
                              >
                                {restoring === v.id ? (
                                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="mr-1 h-3 w-3" />
                                )}
                                Restore
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs"
                              disabled
                            >
                              <GitCompare className="mr-1 h-3 w-3" />
                              Compare
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
