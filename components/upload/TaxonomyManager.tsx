"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { ChevronDown, ChevronUp, Loader2, Sparkles } from "lucide-react";
import { PatternPreview } from "./PatternPreview";
import { LevelValueEditor } from "./LevelValueEditor";

interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

interface TaxonomyManagerProps {
  dataSourceId: string;
  columnName: string;
  sampleValues: string[];
}

export function TaxonomyManager({
  dataSourceId,
  columnName,
  sampleValues,
}: TaxonomyManagerProps) {
  const [delimiter, setDelimiter] = useState("/");
  const [expectedLevels, setExpectedLevels] = useState(0);
  const [levelDefinitions, setLevelDefinitions] = useState<LevelDefinition[]>(
    []
  );
  const [violationMode, setViolationMode] = useState<
    "flag" | "exclude" | "include_only"
  >("flag");
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [discoveringLevel, setDiscoveringLevel] = useState<number | null>(null);

  const updateExpectedLevels = useCallback(
    (count: number) => {
      setExpectedLevels(count);
      setLevelDefinitions((prev) => {
        if (count > prev.length) {
          return [
            ...prev,
            ...Array.from({ length: count - prev.length }, (_, i) => ({
              position: prev.length + i,
              label: `Level ${prev.length + i + 1}`,
              mode: "free_text" as const,
              validValues: [] as string[],
              valuesSource: null,
            })),
          ];
        }
        return prev.slice(0, count);
      });
    },
    []
  );

  const updateLevel = useCallback(
    (position: number, updates: Partial<LevelDefinition>) => {
      setLevelDefinitions((prev) =>
        prev.map((lvl) =>
          lvl.position === position ? { ...lvl, ...updates } : lvl
        )
      );
    },
    []
  );

  const discoverValues = useCallback(
    async (levelPosition: number) => {
      setDiscoveringLevel(levelPosition);
      try {
        const res = await fetch(
          `/api/datasets/${dataSourceId}/discover-taxonomy-values`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataSourceId,
              columnName,
              delimiter,
              levelPosition,
            }),
          }
        );
        if (!res.ok) throw new Error("Discovery failed");
        const { validValues } = await res.json();
        updateLevel(levelPosition, {
          validValues,
          mode: "constrained",
          valuesSource: "ai_discovered",
        });
      } finally {
        setDiscoveringLevel(null);
      }
    },
    [dataSourceId, columnName, delimiter, updateLevel]
  );

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/datasets/${dataSourceId}/validate-taxonomy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataSourceId,
            columnName,
            delimiter,
            expectedLevels,
            levelDefinitions,
            violationMode,
          }),
        }
      );
      if (!res.ok) throw new Error("Validation failed");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        className="cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">
            Taxonomy: {columnName}
          </CardTitle>
          {isExpanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </div>
      </CardHeader>

      {isExpanded && (
        <>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Delimiter</Label>
              <Input
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)}
                placeholder="e.g. / or > or |"
                className="w-32"
              />
            </div>

            {delimiter && (
              <PatternPreview
                sampleValues={sampleValues}
                delimiter={delimiter}
                expectedLevels={expectedLevels}
                levelDefinitions={levelDefinitions}
              />
            )}

            <div className="space-y-2">
              <Label>Expected Levels</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={expectedLevels || ""}
                onChange={(e) =>
                  updateExpectedLevels(parseInt(e.target.value) || 0)
                }
                className="w-24"
              />
            </div>

            {levelDefinitions.map((level) => (
              <div
                key={level.position}
                className="space-y-3 rounded-lg border border-border p-4"
              >
                <div className="flex items-center gap-3">
                  <Input
                    value={level.label}
                    onChange={(e) =>
                      updateLevel(level.position, { label: e.target.value })
                    }
                    placeholder={`Level ${level.position + 1} name`}
                    className="flex-1"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        level.mode === "free_text"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                      onClick={() =>
                        updateLevel(level.position, { mode: "free_text" })
                      }
                    >
                      Free Text
                    </button>
                    <button
                      type="button"
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        level.mode === "constrained"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                      onClick={() =>
                        updateLevel(level.position, { mode: "constrained" })
                      }
                    >
                      Constrained
                    </button>
                  </div>
                </div>

                {level.mode === "constrained" && (
                  <div className="space-y-2">
                    <LevelValueEditor
                      values={level.validValues}
                      onChange={(values) =>
                        updateLevel(level.position, { validValues: values })
                      }
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={discoveringLevel === level.position}
                      onClick={() => discoverValues(level.position)}
                    >
                      {discoveringLevel === level.position ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      Auto-discover with AI
                    </Button>
                  </div>
                )}
              </div>
            ))}

            <div className="space-y-2">
              <Label>Violation Handling</Label>
              <div className="flex gap-4">
                {(
                  [
                    { value: "flag", label: "Flag violations" },
                    { value: "exclude", label: "Exclude violating rows" },
                    {
                      value: "include_only",
                      label: "Include only conforming",
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="violationMode"
                      value={opt.value}
                      checked={violationMode === opt.value}
                      onChange={() => setViolationMode(opt.value)}
                      className="accent-primary"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          </CardContent>

          <CardFooter>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Taxonomy
            </Button>
          </CardFooter>
        </>
      )}
    </Card>
  );
}
