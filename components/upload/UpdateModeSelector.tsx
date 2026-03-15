"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Plus, Check } from "lucide-react";

type UpdateMode = "replace" | "append";

interface UpdateModeSelectorProps {
  onSelect: (mode: UpdateMode) => void;
  existingSchema: Record<string, string>;
  newSchema: Record<string, string>;
}

export function UpdateModeSelector({
  onSelect,
  existingSchema,
  newSchema,
}: UpdateModeSelectorProps) {
  const [selected, setSelected] = useState<UpdateMode | null>(null);

  const compatibility = useMemo(() => {
    if (!existingSchema || !newSchema) return null;

    const existingCols = Object.keys(existingSchema);
    const newCols = Object.keys(newSchema);
    const matching = existingCols.filter((c) => newCols.includes(c));
    const added = newCols.filter((c) => !existingCols.includes(c));
    const removed = existingCols.filter((c) => !newCols.includes(c));
    const typeMismatches = matching.filter(
      (c) => existingSchema[c] !== newSchema[c]
    );

    return {
      matching: matching.length,
      added,
      removed,
      typeMismatches,
      isCompatible: typeMismatches.length === 0,
    };
  }, [existingSchema, newSchema]);

  const modes: Array<{
    value: UpdateMode;
    icon: typeof RefreshCw;
    title: string;
    description: string;
    tooltip: string;
  }> = [
    {
      value: "replace",
      icon: RefreshCw,
      title: "Replace",
      description:
        "Remove all existing data and replace with the new file. Schema changes are allowed.",
      tooltip: "Best when your file represents a complete, updated dataset.",
    },
    {
      value: "append",
      icon: Plus,
      title: "Append",
      description:
        "Add new rows to the existing data. Schemas must be compatible.",
      tooltip:
        "Best for incremental updates where new records are added over time.",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {modes.map((mode) => {
          const Icon = mode.icon;
          const isSelected = selected === mode.value;

          return (
            <Card
              key={mode.value}
              className={`cursor-pointer transition-all ${
                isSelected
                  ? "border-primary ring-2 ring-primary/20"
                  : "hover:border-primary/50"
              }`}
              onClick={() => setSelected(mode.value)}
            >
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div
                    className={`rounded-lg p-2 ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-secondary-foreground"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{mode.title}</CardTitle>
                    <CardDescription className="text-xs">
                      {mode.tooltip}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {mode.description}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {selected && compatibility && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Schema Compatibility</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="success">
                {compatibility.matching} matching columns
              </Badge>
              {compatibility.added.length > 0 && (
                <Badge variant="secondary">
                  +{compatibility.added.length} new columns
                </Badge>
              )}
              {compatibility.removed.length > 0 && (
                <Badge variant="warning">
                  -{compatibility.removed.length} removed columns
                </Badge>
              )}
              {compatibility.typeMismatches.length > 0 && (
                <Badge variant="destructive">
                  {compatibility.typeMismatches.length} type mismatches
                </Badge>
              )}
            </div>

            {selected === "append" && !compatibility.isCompatible && (
              <p className="text-xs text-destructive">
                Append requires compatible schemas. Fix type mismatches first.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Button
        onClick={() => selected && onSelect(selected)}
        disabled={
          !selected ||
          (selected === "append" && !!compatibility && !compatibility.isCompatible)
        }
        className="w-full"
      >
        <Check className="h-4 w-4" />
        Confirm {selected ? modes.find((m) => m.value === selected)?.title : ""}{" "}
        Mode
      </Button>
    </div>
  );
}
