"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  Check,
  Download,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  X,
  FileDown,
} from "lucide-react";
import DataGrid, { type DataGridColumn } from "@/components/ui/data-grid";
import type { TaxonomyInfo } from "./DatasetTabs";

interface Violation {
  id: string;
  taxonomy_id: string | null;
  row_index: number | null;
  column_value: string | null;
  violation_type: string | null;
  violation_detail: { message?: string; issues?: string[]; occurrence_count?: number } | null;
  ai_suggestion: string | null;
  corrected_value: string | null;
  status: string | null;
}

interface TaxonomyGroup {
  taxonomy: TaxonomyInfo & {
    level_definitions: unknown;
    delimiter: string;
  };
  violations: Violation[];
  total_violations: number;
}

interface TaxonomyErrorsTabProps {
  datasetId: string;
  taxonomies: TaxonomyInfo[];
  onOpenTaxonomyConfig: (columnName: string) => void;
}

export function TaxonomyErrorsTab({
  datasetId,
  taxonomies,
  onOpenTaxonomyConfig,
}: TaxonomyErrorsTabProps) {
  const [groups, setGroups] = useState<TaxonomyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [aiCorrecting, setAiCorrecting] = useState<string | null>(null);

  const fetchErrors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/datasets/${datasetId}/taxonomy-errors?per_page=100`
      );
      if (res.ok) {
        const data = await res.json();
        setGroups(data.groups ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [datasetId]);

  useEffect(() => {
    fetchErrors();
  }, [fetchErrors]);

  const handleCorrect = useCallback(
    async (violationId: string, correctedValue: string) => {
      setCorrecting(violationId);
      try {
        const res = await fetch(
          `/api/datasets/${datasetId}/taxonomy-errors`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ violationId, correctedValue }),
          }
        );
        if (res.ok) {
          setGroups((prev) =>
            prev.map((g) => ({
              ...g,
              violations: g.violations.filter((v) => v.id !== violationId),
              total_violations: g.total_violations - 1,
            }))
          );
          setEditingId(null);
        }
      } finally {
        setCorrecting(null);
      }
    },
    [datasetId]
  );

  const handleDismiss = useCallback(
    async (violationId: string) => {
      const res = await fetch(
        `/api/datasets/${datasetId}/taxonomy-errors`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ violationId }),
        }
      );
      if (res.ok) {
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            violations: g.violations.filter((v) => v.id !== violationId),
            total_violations: g.total_violations - 1,
          }))
        );
      }
    },
    [datasetId]
  );

  const handleAiCorrect = useCallback(
    async (taxonomyId: string) => {
      setAiCorrecting(taxonomyId);
      try {
        const res = await fetch(
          `/api/datasets/${datasetId}/ai-correct-taxonomy`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taxonomyId }),
          }
        );
        if (res.ok) {
          const { corrections } = (await res.json()) as {
            corrections: Array<{
              violationId: string;
              suggestedValue: string;
              confidence: number;
              reasoning: string;
            }>;
          };
          const suggestionMap = new Map(
            corrections.map((c) => [c.violationId, c])
          );
          setGroups((prev) =>
            prev.map((g) => ({
              ...g,
              violations: g.violations.map((v) => {
                const suggestion = suggestionMap.get(v.id);
                return suggestion
                  ? { ...v, ai_suggestion: suggestion.suggestedValue }
                  : v;
              }),
            }))
          );
        }
      } finally {
        setAiCorrecting(null);
      }
    },
    [datasetId]
  );

  const downloadErrors = useCallback(
    (group: TaxonomyGroup) => {
      const header = "Occurrences,Column Value,Issues,AI Suggestion\n";
      const rows = group.violations
        .map((v) => {
          const occurrences = v.violation_detail?.occurrence_count ?? v.row_index ?? 1;
          const issues = v.violation_detail?.issues?.join("; ") ?? v.violation_detail?.message ?? v.violation_type ?? "";
          return `${occurrences},"${(v.column_value ?? "").replace(/"/g, '""')}","${issues.replace(/"/g, '""')}","${(v.ai_suggestion ?? "").replace(/"/g, '""')}"`;
        })
        .join("\n");

      const blob = new Blob([header + rows], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `taxonomy_errors_${group.taxonomy.column_name}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
    []
  );

  const exportValidationList = useCallback(
    (group: TaxonomyGroup) => {
      const levelDefs = Array.isArray(group.taxonomy.level_definitions)
        ? (group.taxonomy.level_definitions as Array<{
            position: number;
            label: string;
            mode: string;
            validValues: string[];
          }>)
        : [];

      const sections = levelDefs
        .filter((ld) => ld.mode === "constrained" && ld.validValues.length > 0)
        .map(
          (ld) =>
            `# Level ${ld.position}: ${ld.label}\n${ld.validValues.join("\n")}`
        )
        .join("\n\n");

      const blob = new Blob([sections], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `validation_list_${group.taxonomy.column_name}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
    []
  );

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-muted-foreground" />
          <span className="text-sm text-muted-foreground">
            Loading taxonomy errors...
          </span>
        </CardContent>
      </Card>
    );
  }

  const activeGroups = groups.filter((g) => g.violations.length > 0);

  if (taxonomies.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12">
          <AlertTriangle className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            No taxonomies configured. Configure a taxonomy from the Schema tab
            to see validation errors.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (activeGroups.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12">
          <Check className="h-10 w-10 text-green-500" />
          <p className="text-sm text-muted-foreground">
            No taxonomy violations found. All values conform to the configured
            taxonomies.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((group) => {
        if (group.violations.length === 0) return null;

        return (
          <ViolationGroupCard
            key={group.taxonomy.id}
            group={group}
            editingId={editingId}
            editValue={editValue}
            correcting={correcting}
            aiCorrecting={aiCorrecting}
            onSetEditingId={setEditingId}
            onSetEditValue={setEditValue}
            onCorrect={handleCorrect}
            onDismiss={handleDismiss}
            onAiCorrect={handleAiCorrect}
            onDownload={downloadErrors}
            onExportList={exportValidationList}
            onOpenTaxonomyConfig={onOpenTaxonomyConfig}
          />
        );
      })}
    </div>
  );
}

interface ViolationGroupCardProps {
  group: TaxonomyGroup;
  editingId: string | null;
  editValue: string;
  correcting: string | null;
  aiCorrecting: string | null;
  onSetEditingId: (id: string | null) => void;
  onSetEditValue: (value: string) => void;
  onCorrect: (violationId: string, correctedValue: string) => void;
  onDismiss: (violationId: string) => void;
  onAiCorrect: (taxonomyId: string) => void;
  onDownload: (group: TaxonomyGroup) => void;
  onExportList: (group: TaxonomyGroup) => void;
  onOpenTaxonomyConfig: (columnName: string) => void;
}

function ViolationGroupCard({
  group,
  editingId,
  editValue,
  correcting,
  aiCorrecting,
  onSetEditingId,
  onSetEditValue,
  onCorrect,
  onDismiss,
  onAiCorrect,
  onDownload,
  onExportList,
  onOpenTaxonomyConfig,
}: ViolationGroupCardProps) {
  const gridColumns = useMemo<DataGridColumn[]>(
    () => [
      {
        id: "occurrence_count",
        header: "Rows",
        size: 70,
        enableColumnFilter: false,
        cell: (value: unknown, row: Record<string, unknown>) => {
          const v = row as unknown as Violation;
          const count = v.violation_detail?.occurrence_count ?? v.row_index ?? 1;
          return count > 1 ? (
            <Badge variant="secondary" className="text-[10px]">
              {count}x
            </Badge>
          ) : (
            "1x"
          );
        },
      },
      {
        id: "column_value",
        header: "Value",
        accessorKey: "column_value",
        size: 200,
        cell: (value: unknown, row: Record<string, unknown>) => {
          const v = row as unknown as Violation;
          const isEditing = editingId === v.id;

          if (isEditing) {
            return (
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <Input
                  value={editValue}
                  onChange={(e) => onSetEditValue(e.target.value)}
                  className="h-7 text-xs"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onCorrect(v.id, editValue);
                    if (e.key === "Escape") onSetEditingId(null);
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  disabled={correcting === v.id}
                  onClick={() => onCorrect(v.id, editValue)}
                >
                  {correcting === v.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => onSetEditingId(null)}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            );
          }

          return (
            <span className="font-mono text-xs text-red-600 dark:text-red-400">
              {v.column_value ?? "—"}
            </span>
          );
        },
      },
      {
        id: "issues",
        header: "Issues",
        size: 250,
        enableSorting: false,
        cell: (value: unknown, row: Record<string, unknown>) => {
          const v = row as unknown as Violation;
          const issues = v.violation_detail?.issues ?? [];
          if (issues.length > 1) {
            return (
              <ul className="list-disc pl-3 space-y-0.5">
                {issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            );
          }
          if (issues.length === 1) return <span>{issues[0]}</span>;
          return (
            <span>
              {v.violation_detail?.message ?? v.violation_type ?? ""}
            </span>
          );
        },
      },
      {
        id: "ai_suggestion",
        header: "AI Suggestion",
        accessorKey: "ai_suggestion",
        size: 200,
        cell: (value: unknown, row: Record<string, unknown>) => {
          const v = row as unknown as Violation;
          if (!v.ai_suggestion) {
            return <span className="text-xs text-muted-foreground">—</span>;
          }
          return (
            <div className="flex items-center gap-1">
              <span className="font-mono text-xs text-green-600 dark:text-green-400">
                {v.ai_suggestion}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                title="Accept AI suggestion"
                onClick={(e) => {
                  e.stopPropagation();
                  onCorrect(v.id, v.ai_suggestion!);
                }}
              >
                <Check className="h-3 w-3 text-green-600" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                title="Edit suggestion"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetEditingId(v.id);
                  onSetEditValue(v.ai_suggestion!);
                }}
              >
                <Edit3 className="h-3 w-3" />
              </Button>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        size: 100,
        enableSorting: false,
        enableColumnFilter: false,
        cell: (value: unknown, row: Record<string, unknown>) => {
          const v = row as unknown as Violation;
          const isEditing = editingId === v.id;
          if (isEditing) return null;
          return (
            <div className="flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="Edit value"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetEditingId(v.id);
                  onSetEditValue(v.column_value ?? "");
                }}
              >
                <Edit3 className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="Dismiss"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(v.id);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          );
        },
      },
    ],
    [editingId, editValue, correcting, onCorrect, onDismiss, onSetEditingId, onSetEditValue]
  );

  const violationData = useMemo(
    () =>
      group.violations.map((v) => ({
        ...v,
        occurrence_count: v.violation_detail?.occurrence_count ?? v.row_index ?? 1,
      })) as unknown as Record<string, unknown>[],
    [group.violations]
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              {group.taxonomy.column_name}
            </CardTitle>
            <CardDescription className="mt-1">
              {group.total_violations} violation
              {group.total_violations !== 1 ? "s" : ""} found
              {" · "}delimiter: &ldquo;{group.taxonomy.delimiter}&rdquo;
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              disabled={aiCorrecting === group.taxonomy.id}
              onClick={() => onAiCorrect(group.taxonomy.id)}
            >
              {aiCorrecting === group.taxonomy.id ? (
                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 h-3 w-3" />
              )}
              AI Correction
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => onDownload(group)}
            >
              <Download className="mr-1.5 h-3 w-3" />
              Download
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => onExportList(group)}
            >
              <FileDown className="mr-1.5 h-3 w-3" />
              Export List
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() =>
                onOpenTaxonomyConfig(group.taxonomy.column_name)
              }
            >
              <Plus className="mr-1.5 h-3 w-3" />
              Edit Validation
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <DataGrid
          columns={gridColumns}
          data={violationData}
          enableSorting
          enableFiltering
          enableColumnResizing
          maxHeight="400px"
          compact
        />
        {group.total_violations > group.violations.length && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Showing {group.violations.length} of{" "}
            {group.total_violations} violations
          </p>
        )}
      </CardContent>
    </Card>
  );
}
