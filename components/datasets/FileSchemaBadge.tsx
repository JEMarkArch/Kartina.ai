"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Sparkles,
  XCircle,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Ban,
  Wrench,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export interface SchemaIssue {
  type: "extra_column" | "missing_column" | "type_mismatch" | "renamed_column";
  columnName: string;
  expected?: string;
  actual?: string;
  severity: "warning" | "error";
  autoFixable: boolean;
  suggestedFix?: string;
}

interface FileSchemaBadgeProps {
  datasetId: string;
  sourceId: string;
  status: string;
  issues: SchemaIssue[];
  storagePath: string | null;
  onStatusChange: () => void;
}

const STATUS_CONFIG: Record<
  string,
  { label: string; variant: "success" | "destructive" | "warning" | "secondary"; icon: typeof CheckCircle2; spin?: boolean }
> = {
  ok: { label: "Active", variant: "success", icon: CheckCircle2 },
  schema_mismatch: { label: "Schema Mismatch", variant: "destructive", icon: AlertTriangle },
  healing: { label: "Healing...", variant: "warning", icon: Loader2, spin: true },
  healed: { label: "Healed", variant: "success", icon: Wrench },
  rejected: { label: "Rejected", variant: "secondary", icon: Ban },
};

const ISSUE_TYPE_LABELS: Record<string, string> = {
  extra_column: "Extra Column",
  missing_column: "Missing Column",
  type_mismatch: "Type Mismatch",
  renamed_column: "Renamed Column",
};

export default function FileSchemaBadge({
  datasetId,
  sourceId,
  status,
  issues,
  storagePath,
  onStatusChange,
}: FileSchemaBadgeProps) {
  const [expanded, setExpanded] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const config = STATUS_CONFIG[status] ?? {
    label: status,
    variant: "secondary" as const,
    icon: CheckCircle2,
  };
  const StatusIcon = config.icon;

  async function handleHeal() {
    setActionLoading("heal");
    try {
      const res = await fetch(`/api/datasets/${datasetId}/heal-source`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, action: "heal" }),
      });
      if (res.ok) onStatusChange();
    } finally {
      setActionLoading(null);
    }
  }

  async function handleReject() {
    setActionLoading("reject");
    try {
      const res = await fetch(`/api/datasets/${datasetId}/heal-source`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, action: "reject" }),
      });
      if (res.ok) onStatusChange();
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDownload() {
    if (!storagePath) return;
    setActionLoading("download");
    try {
      const supabase = createClient();
      const { data } = await supabase.storage
        .from("uploads")
        .createSignedUrl(storagePath, 60);
      if (data?.signedUrl) {
        window.open(data.signedUrl, "_blank");
      }
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Badge variant={config.variant} className="gap-1.5">
          <StatusIcon className={`h-3 w-3 ${config.spin ? "animate-spin" : ""}`} />
          {config.label}
        </Badge>

        {status === "schema_mismatch" && issues.length > 0 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            {expanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            {issues.length} issue{issues.length !== 1 ? "s" : ""}
          </button>
        )}
      </div>

      {status === "schema_mismatch" && expanded && issues.length > 0 && (
        <div className="space-y-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 dark:bg-destructive/10">
          <div className="space-y-1.5">
            {issues.map((issue, i) => (
              <div
                key={`${issue.columnName}-${issue.type}-${i}`}
                className="flex items-start gap-2 text-xs"
              >
                <span
                  className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    issue.severity === "error" ? "bg-destructive" : "bg-amber-500"
                  }`}
                />
                <div className="flex-1">
                  <span className="font-medium">{ISSUE_TYPE_LABELS[issue.type] ?? issue.type}</span>
                  {" — "}
                  <span className="font-mono">{issue.columnName}</span>
                  {issue.expected && issue.actual && (
                    <span className="text-muted-foreground">
                      {" "}(expected <span className="font-mono">{issue.expected}</span>, got{" "}
                      <span className="font-mono">{issue.actual}</span>)
                    </span>
                  )}
                  {issue.suggestedFix && (
                    <span className="text-muted-foreground"> — Fix: {issue.suggestedFix}</span>
                  )}
                  {issue.autoFixable && (
                    <Badge variant="secondary" className="ml-1.5 text-[9px]">
                      Auto-fixable
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-destructive/20 pt-3">
            {storagePath && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={actionLoading !== null}
                onClick={handleDownload}
              >
                {actionLoading === "download" ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : (
                  <Download className="mr-1 h-3 w-3" />
                )}
                Download Original
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={actionLoading !== null}
              onClick={handleHeal}
            >
              {actionLoading === "heal" ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="mr-1 h-3 w-3" />
              )}
              Heal with AI
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs text-destructive hover:text-destructive"
              disabled={actionLoading !== null}
              onClick={handleReject}
            >
              {actionLoading === "reject" ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <XCircle className="mr-1 h-3 w-3" />
              )}
              Reject File
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
