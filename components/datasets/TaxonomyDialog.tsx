"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  TaxonomyManager,
  type TaxonomyConfig,
} from "./TaxonomyManager";

interface TaxonomyDialogProps {
  datasetId: string;
  dataSourceId: string;
  columnName: string;
  sampleValues: string[];
  initialConfig?: TaxonomyConfig | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (result: { taxonomy_id: string; violation_count: number }) => void;
  onDeleted?: () => void;
}

export function TaxonomyDialog({
  datasetId,
  dataSourceId,
  columnName,
  sampleValues,
  initialConfig,
  open,
  onOpenChange,
  onSaved,
  onDeleted,
}: TaxonomyDialogProps) {
  const [lastResult, setLastResult] = useState<{
    taxonomy_id: string;
    violation_count: number;
  } | null>(null);

  const handleSaved = (result: {
    taxonomy_id: string;
    violation_count: number;
  }) => {
    setLastResult(result);
    onSaved?.(result);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Taxonomy Configuration
            <Badge variant="secondary" className="text-xs font-mono">
              {columnName}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Define the taxonomy structure, delimiters, and valid values for this
            dimension column.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4">
          <TaxonomyManager
            datasetId={datasetId}
            dataSourceId={dataSourceId}
            columnName={columnName}
            sampleValues={sampleValues}
            initialConfig={initialConfig}
            onSaved={handleSaved}
            onDeleted={() => {
              onDeleted?.();
              onOpenChange(false);
            }}
          />
        </div>

        {lastResult && (
          <div className="mt-4 rounded-lg border p-3">
            <p className="text-sm">
              Taxonomy saved.{" "}
              {lastResult.violation_count > 0 ? (
                <span className="font-medium text-amber-600">
                  {lastResult.violation_count} violation
                  {lastResult.violation_count !== 1 ? "s" : ""} found.
                </span>
              ) : (
                <span className="font-medium text-green-600">
                  All values conform to the taxonomy.
                </span>
              )}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
