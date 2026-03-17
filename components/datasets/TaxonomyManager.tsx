"use client";

import { useState, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  X,
  ChevronDown,
  ChevronRight,
  Database,
  Code2,
} from "lucide-react";
import { PatternPreview } from "./PatternPreview";
import { LevelValueEditor } from "./LevelValueEditor";

export interface LevelDefinition {
  position: number;
  label: string;
  mode: "free_text" | "constrained";
  validValues: string[];
  valuesSource: string | null;
}

export interface PositionDelimiter {
  position: number;
  delimiter: string;
}

export interface TaxonomyConfig {
  taxonomyId?: string;
  delimiterMode: "global" | "position_specific";
  delimiter: string;
  positionDelimiters: PositionDelimiter[];
  expectedLevels: number;
  levelDefinitions: LevelDefinition[];
  violationMode: "flag" | "exclude" | "include_only";
}

interface TaxonomyManagerProps {
  datasetId: string;
  dataSourceId: string;
  columnName: string;
  sampleValues: string[];
  initialConfig?: TaxonomyConfig | null;
  onSaved?: (result: { taxonomy_id: string; violation_count: number }) => void;
  onDeleted?: () => void;
}

interface PositionQueryData {
  sql: string;
  values: Array<{ value: string; count: number }>;
  total: number;
  loading: boolean;
}

const DEFAULT_CONFIG: TaxonomyConfig = {
  delimiterMode: "global",
  delimiter: "/",
  positionDelimiters: [],
  expectedLevels: 0,
  levelDefinitions: [],
  violationMode: "flag",
};

export function TaxonomyManager({
  datasetId,
  dataSourceId,
  columnName,
  sampleValues,
  initialConfig,
  onSaved,
  onDeleted,
}: TaxonomyManagerProps) {
  const init = initialConfig ?? DEFAULT_CONFIG;

  const [delimiterMode, setDelimiterMode] = useState(init.delimiterMode);
  const [delimiter, setDelimiter] = useState(init.delimiter);
  const [positionDelimiters, setPositionDelimiters] = useState<PositionDelimiter[]>(
    init.positionDelimiters
  );
  const [expectedLevels, setExpectedLevels] = useState(init.expectedLevels);
  const [levelDefinitions, setLevelDefinitions] = useState<LevelDefinition[]>(
    init.levelDefinitions
  );
  const [violationMode, setViolationMode] = useState(init.violationMode);
  const [isSaving, setIsSaving] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [discoveringLevel, setDiscoveringLevel] = useState<number | null>(null);
  const [taxonomyId, setTaxonomyId] = useState(init.taxonomyId);
  const [isLoading, setIsLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Per-position SQL query data and expansion state
  const [positionQueryData, setPositionQueryData] = useState<Record<number, PositionQueryData>>({});
  const [expandedQueryPositions, setExpandedQueryPositions] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!init.taxonomyId) return;
    let cancelled = false;
    setIsLoading(true);
    fetch(`/api/datasets/${datasetId}/validate-taxonomy?taxonomyId=${init.taxonomyId}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data.taxonomy) return;
        const t = data.taxonomy;

        setDelimiterMode(t.delimiter_mode ?? "global");
        setDelimiter(t.delimiter ?? "/");
        setViolationMode(t.violation_mode ?? "flag");
        setExpectedLevels(t.expected_levels ?? 0);

        const rawPosDels = t.position_delimiters;
        if (Array.isArray(rawPosDels)) {
          setPositionDelimiters(
            rawPosDels.map((pd: Record<string, unknown>, i: number) => ({
              position: typeof pd.position === "number" ? pd.position : i,
              delimiter: typeof pd.delimiter === "string" ? pd.delimiter : "_",
            }))
          );
        }

        const rawLevels = t.level_definitions;
        if (Array.isArray(rawLevels)) {
          setLevelDefinitions(
            rawLevels.map((lvl: Record<string, unknown>, i: number) => ({
              position: typeof lvl.position === "number" ? lvl.position : i,
              label: typeof lvl.label === "string" ? lvl.label : `Level ${i + 1}`,
              mode: lvl.mode === "constrained" ? ("constrained" as const) : ("free_text" as const),
              validValues: Array.isArray(lvl.validValues)
                ? (lvl.validValues as string[]).map(String)
                : Array.isArray(lvl.valid_values)
                  ? (lvl.valid_values as string[]).map(String)
                  : [],
              valuesSource: typeof lvl.valuesSource === "string"
                ? lvl.valuesSource
                : typeof lvl.values_source === "string"
                  ? (lvl.values_source as string)
                  : null,
            }))
          );
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [datasetId, init.taxonomyId]);

  const updateExpectedLevels = useCallback(
    (count: number) => {
      setExpectedLevels(count);
      setLevelDefinitions((prev) => {
        const sorted = [...prev].sort((a, b) => a.position - b.position);
        if (count > sorted.length) {
          const maxPos = sorted.length > 0 ? sorted[sorted.length - 1].position : -1;
          return [
            ...sorted,
            ...Array.from({ length: count - sorted.length }, (_, i) => ({
              position: maxPos + 1 + i,
              label: `Level ${maxPos + 2 + i}`,
              mode: "free_text" as const,
              validValues: [] as string[],
              valuesSource: null,
            })),
          ];
        }
        const kept = sorted.slice(0, count);
        return kept.map((lvl, i) => ({ ...lvl, position: i }));
      });
      if (delimiterMode === "position_specific") {
        setPositionDelimiters((prev) => {
          const sorted = [...prev].sort((a, b) => a.position - b.position);
          const needed = Math.max(0, count - 1);
          if (needed > sorted.length) {
            const maxPos = sorted.length > 0 ? sorted[sorted.length - 1].position : -1;
            return [
              ...sorted,
              ...Array.from({ length: needed - sorted.length }, (_, i) => ({
                position: maxPos + 1 + i,
                delimiter: sorted[0]?.delimiter ?? "_",
              })),
            ];
          }
          return sorted.slice(0, needed).map((pd, i) => ({ ...pd, position: i }));
        });
      }
    },
    [delimiterMode]
  );

  const removePosition = useCallback(
    (positionToRemove: number) => {
      setLevelDefinitions((prev) => {
        const filtered = prev.filter((lvl) => lvl.position !== positionToRemove);
        return filtered
          .sort((a, b) => a.position - b.position)
          .map((lvl, i) => ({ ...lvl, position: i }));
      });
      setExpectedLevels((prev) => Math.max(0, prev - 1));
      if (delimiterMode === "position_specific") {
        setPositionDelimiters((prev) => {
          const newCount = Math.max(0, expectedLevels - 2);
          return prev
            .sort((a, b) => a.position - b.position)
            .slice(0, newCount)
            .map((pd, i) => ({ ...pd, position: i }));
        });
      }
      // Clean up query data for removed position
      setPositionQueryData((prev) => {
        const next = { ...prev };
        delete next[positionToRemove];
        return next;
      });
      setExpandedQueryPositions((prev) => {
        const next = new Set(prev);
        next.delete(positionToRemove);
        return next;
      });
    },
    [delimiterMode, expectedLevels]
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

  const updatePositionDelimiter = useCallback(
    (position: number, delim: string) => {
      setPositionDelimiters((prev) =>
        prev.map((pd) =>
          pd.position === position ? { ...pd, delimiter: delim } : pd
        )
      );
    },
    []
  );

  const fetchPositionData = useCallback(
    async (levelPosition: number) => {
      setPositionQueryData((prev) => ({
        ...prev,
        [levelPosition]: { sql: "", values: [], total: 0, loading: true },
      }));

      try {
        const effectiveDelimiter =
          delimiterMode === "position_specific"
            ? positionDelimiters[levelPosition]?.delimiter ?? delimiter
            : delimiter;

        const res = await fetch(
          `/api/datasets/${datasetId}/discover-taxonomy-values`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataSourceId,
              columnName,
              delimiter: effectiveDelimiter,
              levelPosition,
              raw: true,
            }),
          }
        );
        if (!res.ok) throw new Error("Query failed");
        const result = await res.json();
        setPositionQueryData((prev) => ({
          ...prev,
          [levelPosition]: {
            sql: result.sql ?? "",
            values: result.values ?? [],
            total: result.total ?? 0,
            loading: false,
          },
        }));
      } catch {
        setPositionQueryData((prev) => ({
          ...prev,
          [levelPosition]: { sql: "Query failed", values: [], total: 0, loading: false },
        }));
      }
    },
    [datasetId, dataSourceId, columnName, delimiter, delimiterMode, positionDelimiters]
  );

  const toggleQueryExpansion = useCallback(
    (position: number) => {
      setExpandedQueryPositions((prev) => {
        const next = new Set(prev);
        if (next.has(position)) {
          next.delete(position);
        } else {
          next.add(position);
          if (!positionQueryData[position] || positionQueryData[position].values.length === 0) {
            fetchPositionData(position);
          }
        }
        return next;
      });
    },
    [positionQueryData, fetchPositionData]
  );

  const discoverValues = useCallback(
    async (levelPosition: number) => {
      setDiscoveringLevel(levelPosition);
      try {
        const effectiveDelimiter =
          delimiterMode === "position_specific"
            ? positionDelimiters[0]?.delimiter ?? delimiter
            : delimiter;

        const res = await fetch(
          `/api/datasets/${datasetId}/discover-taxonomy-values`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataSourceId,
              columnName,
              delimiter: effectiveDelimiter,
              levelPosition,
            }),
          }
        );
        if (!res.ok) throw new Error("Discovery failed");
        const result = await res.json();
        const validValues =
          result.validValues?.map(
            (v: { value: string }) => v.value
          ) ?? [];
        updateLevel(levelPosition, {
          validValues,
          mode: "constrained",
          valuesSource: "ai_discovered",
        });
      } finally {
        setDiscoveringLevel(null);
      }
    },
    [datasetId, dataSourceId, columnName, delimiter, delimiterMode, positionDelimiters, updateLevel]
  );

  const handleAiDetect = useCallback(async () => {
    setIsDetecting(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/detect-taxonomy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataSourceId, columnName }),
      });
      if (!res.ok) throw new Error("Detection failed");
      const detected = await res.json();

      setDelimiterMode(detected.delimiter_mode ?? "global");
      setDelimiter(detected.delimiter ?? "/");

      const rawPosDels = detected.position_delimiters ?? [];
      setPositionDelimiters(
        rawPosDels.map((pd: { position: number; delimiter: string }, i: number) => ({
          position: typeof pd.position === "number" ? pd.position : i,
          delimiter: pd.delimiter ?? "_",
        }))
      );

      const rawLevels = detected.level_definitions ?? [];
      setExpectedLevels(detected.expected_levels ?? rawLevels.length);
      const sortedLevels = [...rawLevels].sort(
        (a: { position: number }, b: { position: number }) => a.position - b.position
      );
      setLevelDefinitions(
        sortedLevels.map((ld: Record<string, unknown>, i: number) => ({
          position: i,
          label: typeof ld.label === "string" ? ld.label : `Level ${i + 1}`,
          mode: ld.mode === "constrained" ? ("constrained" as const) : ("free_text" as const),
          validValues: Array.isArray(ld.validValues)
            ? (ld.validValues as string[])
            : [],
          valuesSource: typeof ld.valuesSource === "string" ? ld.valuesSource : null,
        }))
      );
      // Reset query data on new detection
      setPositionQueryData({});
      setExpandedQueryPositions(new Set());
    } finally {
      setIsDetecting(false);
    }
  }, [datasetId, dataSourceId, columnName]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/datasets/${datasetId}/validate-taxonomy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataSourceId,
            columnName,
            taxonomyId,
            delimiterMode,
            delimiter,
            positionDelimiters:
              delimiterMode === "position_specific" ? positionDelimiters : undefined,
            expectedLevels,
            levelDefinitions,
            violationMode,
          }),
        }
      );
      if (!res.ok) throw new Error("Validation failed");
      const result = await res.json();
      setTaxonomyId(result.taxonomy_id);
      onSaved?.({
        taxonomy_id: result.taxonomy_id,
        violation_count: result.violation_count,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!taxonomyId) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/delete-taxonomy`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taxonomyId }),
      });
      if (!res.ok) throw new Error("Delete failed");
      onDeleted?.();
    } finally {
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Loading taxonomy configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header row: AI detect + taxonomy ID */}
      <div className="flex items-center justify-between rounded-lg bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-3">
          <Button
            variant="default"
            size="sm"
            disabled={isDetecting}
            onClick={handleAiDetect}
          >
            {isDetecting ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            )}
            Auto-detect with AI
          </Button>
          {isDetecting && (
            <span className="text-xs text-muted-foreground animate-pulse">
              Analyzing column values &mdash; this may take a moment...
            </span>
          )}
        </div>
        {taxonomyId && (
          <span className="text-[10px] text-muted-foreground font-mono">
            ID: {taxonomyId.slice(0, 8)}
          </span>
        )}
      </div>

      {/* Delimiter configuration */}
      <div className="grid grid-cols-[1fr_auto] gap-4 items-end">
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Delimiter
          </Label>
          <div className="flex items-center gap-2">
            <div className="flex rounded-md border overflow-hidden">
              <button
                type="button"
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  delimiterMode === "global"
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted"
                }`}
                onClick={() => setDelimiterMode("global")}
              >
                Global
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 text-xs font-medium transition-colors border-l ${
                  delimiterMode === "position_specific"
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted"
                }`}
                onClick={() => {
                  setDelimiterMode("position_specific");
                  if (positionDelimiters.length === 0 && expectedLevels > 1) {
                    setPositionDelimiters(
                      Array.from({ length: expectedLevels - 1 }, (_, i) => ({
                        position: i,
                        delimiter: delimiter || "_",
                      }))
                    );
                  }
                }}
              >
                Per-Position
              </button>
            </div>
            {delimiterMode === "global" && (
              <Input
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)}
                placeholder="e.g. _ or / or |"
                className="w-24 h-8 text-center font-mono"
              />
            )}
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Positions
          </Label>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => updateExpectedLevels(Math.max(0, expectedLevels - 1))}
              disabled={expectedLevels <= 0}
            >
              <Minus className="h-3 w-3" />
            </Button>
            <Input
              type="number"
              min={0}
              max={20}
              value={expectedLevels || ""}
              onChange={(e) =>
                updateExpectedLevels(parseInt(e.target.value) || 0)
              }
              className="w-16 h-8 text-center font-mono"
            />
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => updateExpectedLevels(expectedLevels + 1)}
              disabled={expectedLevels >= 20}
            >
              <Plus className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>

      {/* Position-specific delimiters */}
      {delimiterMode === "position_specific" && positionDelimiters.length > 0 && (
        <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Delimiters Between Positions
          </Label>
          <div className="grid grid-cols-2 gap-2">
            {positionDelimiters.map((pd) => (
              <div key={pd.position} className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                  {pd.position + 1} → {pd.position + 2}
                </span>
                <Input
                  value={pd.delimiter}
                  onChange={(e) =>
                    updatePositionDelimiter(pd.position, e.target.value)
                  }
                  className="w-16 h-7 text-center font-mono text-xs"
                  placeholder="_"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pattern preview */}
      {(delimiter || positionDelimiters.length > 0) && expectedLevels > 0 && (
        <PatternPreview
          sampleValues={sampleValues}
          delimiterMode={delimiterMode}
          delimiter={delimiter}
          positionDelimiters={positionDelimiters}
          expectedLevels={expectedLevels}
          levelDefinitions={levelDefinitions}
        />
      )}

      {/* Level definitions */}
      {levelDefinitions.length > 0 && (
        <div className="space-y-3">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Position Definitions
          </Label>
          {levelDefinitions.map((level) => {
            const qd = positionQueryData[level.position];
            const isQueryExpanded = expandedQueryPositions.has(level.position);

            return (
              <div
                key={level.position}
                className="rounded-lg border border-border overflow-hidden"
              >
                {/* Position header */}
                <div className="flex items-center gap-2 bg-muted/30 px-3 py-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary shrink-0">
                    {level.position + 1}
                  </span>
                  <Input
                    value={level.label}
                    onChange={(e) =>
                      updateLevel(level.position, { label: e.target.value })
                    }
                    placeholder={`Level ${level.position + 1} name`}
                    className="flex-1 h-7 text-sm bg-background"
                  />
                  <div className="flex items-center gap-1">
                    <div className="flex rounded-md border overflow-hidden">
                      <button
                        type="button"
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          level.mode === "free_text"
                            ? "bg-primary text-primary-foreground"
                            : "bg-background text-muted-foreground hover:bg-muted"
                        }`}
                        onClick={() =>
                          updateLevel(level.position, {
                            mode: "free_text",
                            validValues: [],
                          })
                        }
                      >
                        Free Text
                      </button>
                      <button
                        type="button"
                        className={`px-2.5 py-1 text-[11px] font-medium transition-colors border-l ${
                          level.mode === "constrained"
                            ? "bg-primary text-primary-foreground"
                            : "bg-background text-muted-foreground hover:bg-muted"
                        }`}
                        onClick={() =>
                          updateLevel(level.position, { mode: "constrained" })
                        }
                      >
                        Constrained
                      </button>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      title="Remove this position"
                      onClick={() => removePosition(level.position)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Constrained: value editor + AI discover */}
                {level.mode === "constrained" && (
                  <div className="p-3 space-y-2 border-t">
                    <LevelValueEditor
                      values={level.validValues}
                      onChange={(values) =>
                        updateLevel(level.position, { validValues: values })
                      }
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        disabled={discoveringLevel === level.position}
                        onClick={() => discoverValues(level.position)}
                      >
                        {discoveringLevel === level.position ? (
                          <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="mr-1.5 h-3 w-3" />
                        )}
                        AI Discover Values
                      </Button>
                      {level.validValues.length > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          {level.validValues.length} valid values defined
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* SQL Query Viewer - collapsible */}
                <div className="border-t">
                  <button
                    type="button"
                    onClick={() => toggleQueryExpansion(level.position)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-muted/30 transition-colors"
                  >
                    {isQueryExpanded ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    <Database className="h-3 w-3" />
                    View Distinct Values (SQL)
                    {qd && !qd.loading && qd.total > 0 && (
                      <span className="ml-auto font-mono text-[10px]">
                        {qd.total} distinct
                      </span>
                    )}
                  </button>

                  {isQueryExpanded && (
                    <div className="border-t bg-muted/10 p-3 space-y-2">
                      {qd?.loading ? (
                        <div className="flex items-center gap-2 py-4 justify-center">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">Running query...</span>
                        </div>
                      ) : qd ? (
                        <>
                          {/* SQL query display */}
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              <Code2 className="h-3 w-3" />
                              SQL Query
                            </div>
                            <pre className="rounded-md bg-background border p-2 text-[11px] font-mono text-muted-foreground overflow-x-auto whitespace-pre-wrap break-all">
                              {qd.sql}
                            </pre>
                          </div>

                          {/* Results table */}
                          {qd.values.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Results ({qd.total} distinct values)
                              </div>
                              <div className="max-h-48 overflow-y-auto rounded-md border">
                                <table className="w-full text-xs">
                                  <thead>
                                    <tr className="bg-muted/40 sticky top-0">
                                      <th className="px-2 py-1 text-left font-medium text-muted-foreground">Value</th>
                                      <th className="px-2 py-1 text-right font-medium text-muted-foreground w-20">Count</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {qd.values.map((v, idx) => (
                                      <tr key={idx} className="border-t border-border/30">
                                        <td className="px-2 py-0.5 font-mono">{v.value}</td>
                                        <td className="px-2 py-0.5 text-right text-muted-foreground">{v.count.toLocaleString()}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-xs"
                            onClick={() => fetchPositionData(level.position)}
                          >
                            <Loader2 className="mr-1.5 h-3 w-3" />
                            Refresh
                          </Button>
                        </>
                      ) : (
                        <div className="py-4 text-center text-xs text-muted-foreground">
                          Loading...
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Add position shortcut */}
          <Button
            variant="outline"
            size="sm"
            className="w-full border-dashed text-xs text-muted-foreground"
            onClick={() => updateExpectedLevels(expectedLevels + 1)}
            disabled={expectedLevels >= 20}
          >
            <Plus className="mr-1.5 h-3 w-3" />
            Add Position
          </Button>
        </div>
      )}

      {/* Violation handling */}
      <div className="rounded-lg border p-3 space-y-2">
        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Violation Handling
        </Label>
        <div className="flex gap-3">
          {(
            [
              { value: "flag", label: "Flag violations", desc: "Show in errors tab" },
              { value: "exclude", label: "Exclude rows", desc: "Hide violating rows" },
              { value: "include_only", label: "Include only valid", desc: "Only show conforming" },
            ] as const
          ).map((opt) => (
            <label
              key={opt.value}
              className={`flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-lg border p-2.5 text-center transition-colors ${
                violationMode === opt.value
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/30 hover:bg-muted/50"
              }`}
            >
              <input
                type="radio"
                name="violationMode"
                value={opt.value}
                checked={violationMode === opt.value}
                onChange={() => setViolationMode(opt.value)}
                className="sr-only"
              />
              <span className="text-xs font-medium">{opt.label}</span>
              <span className="text-[10px] text-muted-foreground">{opt.desc}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Actions footer */}
      <div className="flex items-center gap-2 border-t pt-4">
        <Button onClick={handleSave} disabled={isSaving || isDeleting} className="px-6">
          {isSaving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
          Save &amp; Validate
        </Button>
        <div className="flex-1" />
        {taxonomyId && !confirmDelete && (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={() => setConfirmDelete(true)}
            disabled={isSaving || isDeleting}
          >
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            Delete
          </Button>
        )}
        {taxonomyId && confirmDelete && (
          <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-1.5">
            <span className="text-xs text-destructive">Delete this taxonomy?</span>
            <Button
              variant="destructive"
              size="sm"
              className="h-6 text-xs"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Yes, Delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-xs"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
