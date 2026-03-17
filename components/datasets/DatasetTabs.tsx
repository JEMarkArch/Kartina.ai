"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  FileSpreadsheet,
  Table2,
  Columns3,
  Link2,
  Pencil,
  Database,
  EyeOff,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Settings2,
} from "lucide-react";
import DataSourceActions from "./DataSourceActions";
import DataTableView from "./DataTableView";
import { AggregationSelect } from "./AggregationSelect";
import { DateFormatSelect } from "./DateFormatSelect";
import { TaxonomyDialog } from "./TaxonomyDialog";
import { TaxonomyErrorsTab } from "./TaxonomyErrorsTab";
import OverlapSettings from "./OverlapSettings";
import FileSchemaBadge, { type SchemaIssue } from "./FileSchemaBadge";
import type { TaxonomyConfig } from "./TaxonomyManager";
import type { DateTimeFormatConfig } from "@/components/ui/data-grid";

interface SchemaMeta {
  name: string;
  original_name: string;
  type: string;
  distinct_count: number;
  min: string | number | null;
  max: string | number | null;
  sample_values: string[];
}

interface SourceInfo {
  id: string;
  fileName: string;
  fileType: string;
  tableName: string;
  schemaMeta: SchemaMeta[];
  rowCount: number;
  lastUpdatedAt: string;
  ingestionStatus?: string | null;
  schemaIssues?: unknown[] | null;
  storagePath?: string | null;
}

interface ColumnLink {
  id: string;
  source_a_id: string;
  source_b_id: string;
  source_a_col: string;
  source_b_col: string;
  link_type: string;
  ai_confidence: number;
}

interface ConnectedDataset {
  id: string;
  name: string;
  schema: { name: string; original_name?: string; type: string }[];
  totalRows: number;
  fileCount: number;
}

interface ExcludedCol {
  datasetId: string;
  column: string;
}

interface ColumnSettingState {
  aggregation: string | null;
  displayFormat: string | null;
  formatLocale: string | null;
}

export interface TaxonomyInfo {
  id: string;
  column_name: string;
  delimiter: string;
  delimiter_mode: string | null;
  position_delimiters: unknown;
  expected_levels: number | null;
  level_definitions: unknown;
  violation_mode: string | null;
  data_source_id: string | null;
  violation_count?: number;
}

interface DatasetTabsProps {
  datasetId: string;
  datasetName: string;
  sources: SourceInfo[];
  columnLinks?: ColumnLink[];
  connectedDatasets?: ConnectedDataset[];
  excludedColumns?: ExcludedCol[];
  taxonomies?: TaxonomyInfo[];
}

const NUMERIC_TYPES = new Set([
  "int", "int2", "int4", "int8", "integer", "bigint", "smallint",
  "numeric", "decimal", "float", "float4", "float8", "real",
  "double precision", "money",
]);

const DATE_TYPES = new Set([
  "date", "timestamp", "timestamptz", "timestamp with time zone",
  "timestamp without time zone", "time", "timetz",
]);

const WIRE_COLORS = [
  "#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
];

const JOIN_LABELS: Record<string, string> = {
  inner: "Inner", left: "Left", right: "Right", full_outer: "Full Outer",
};

export default function DatasetTabs({
  datasetId,
  datasetName,
  sources,
  columnLinks = [],
  connectedDatasets = [],
  excludedColumns = [],
  taxonomies = [],
}: DatasetTabsProps) {
  type TabId = "schema" | "files" | "data" | "joins" | "taxonomy_errors";
  const [activeTab, setActiveTab] = useState<TabId>("schema");
  const [activeSourceFilter, setActiveSourceFilter] = useState<string | null>(null);
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());

  const [columnSettings, setColumnSettings] = useState<
    Record<string, ColumnSettingState>
  >({});
  const [taxonomyDialogCol, setTaxonomyDialogCol] = useState<string | null>(null);
  const [taxonomyMap, setTaxonomyMap] = useState<Record<string, TaxonomyInfo>>(() => {
    const map: Record<string, TaxonomyInfo> = {};
    for (const t of taxonomies) map[t.column_name] = t;
    return map;
  });

  const totalViolations = Object.values(taxonomyMap).reduce(
    (sum, t) => sum + (t.violation_count ?? 0),
    0
  );

  const dateTimeFormats = useMemo(() => {
    const map: Record<string, DateTimeFormatConfig> = {};
    for (const [colName, cs] of Object.entries(columnSettings)) {
      if (cs.displayFormat) {
        map[colName] = {
          displayFormat: cs.displayFormat,
          formatLocale: cs.formatLocale,
        };
      }
    }
    return map;
  }, [columnSettings]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/datasets/${datasetId}/column-settings`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const map: Record<string, ColumnSettingState> = {};
        for (const s of data.settings ?? []) {
          map[s.column_name] = {
            aggregation: s.aggregation,
            displayFormat: s.display_format,
            formatLocale: s.format_locale,
          };
        }
        setColumnSettings(map);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [datasetId]);

  const updateColumnSetting = useCallback(
    (colName: string, updates: Partial<ColumnSettingState>) => {
      setColumnSettings((prev) => ({
        ...prev,
        [colName]: { ...prev[colName], ...updates } as ColumnSettingState,
      }));
    },
    []
  );

  // Build unified schema (merged across all files)
  const unifiedSchema = (() => {
    const colMap = new Map<string, SchemaMeta>();
    for (const src of sources) {
      for (const col of src.schemaMeta ?? []) {
        if (col.name === "id" || col.name === "owner_id") continue;
        if (!colMap.has(col.name)) {
          colMap.set(col.name, col);
        }
      }
    }
    return Array.from(colMap.values());
  })();

  const firstSourceId = sources[0]?.id ?? "";

  function getColumnCategory(type: string): "numeric" | "date" | "text" {
    const t = type.toLowerCase();
    if (NUMERIC_TYPES.has(t)) return "numeric";
    if (DATE_TYPES.has(t)) return "date";
    return "text";
  }

  function buildTaxonomyConfig(tax: TaxonomyInfo): TaxonomyConfig {
    const rawLevels = tax.level_definitions;
    const levelDefs: TaxonomyConfig["levelDefinitions"] = [];
    if (Array.isArray(rawLevels)) {
      for (const item of rawLevels) {
        const obj = item as Record<string, unknown>;
        levelDefs.push({
          position: typeof obj.position === "number" ? obj.position : levelDefs.length,
          label: typeof obj.label === "string" ? obj.label : `Level ${levelDefs.length + 1}`,
          mode: obj.mode === "constrained" ? "constrained" : "free_text",
          validValues: Array.isArray(obj.validValues)
            ? (obj.validValues as string[]).map(String)
            : Array.isArray(obj.valid_values)
              ? (obj.valid_values as string[]).map(String)
              : [],
          valuesSource: typeof obj.valuesSource === "string"
            ? obj.valuesSource
            : typeof obj.values_source === "string"
              ? obj.values_source
              : null,
        });
      }
    }

    const rawPosDels = tax.position_delimiters;
    const posDels: TaxonomyConfig["positionDelimiters"] = [];
    if (Array.isArray(rawPosDels)) {
      for (const item of rawPosDels) {
        const obj = item as Record<string, unknown>;
        posDels.push({
          position: typeof obj.position === "number" ? obj.position : posDels.length,
          delimiter: typeof obj.delimiter === "string" ? obj.delimiter : "_",
        });
      }
    }

    return {
      taxonomyId: tax.id,
      delimiterMode:
        (tax.delimiter_mode as "global" | "position_specific") ?? "global",
      delimiter: tax.delimiter,
      positionDelimiters: posDels,
      expectedLevels: tax.expected_levels ?? 0,
      levelDefinitions: levelDefs,
      violationMode:
        (tax.violation_mode as "flag" | "exclude" | "include_only") ?? "flag",
    };
  }

  const tabs: { id: TabId; label: string; icon: typeof Table2; badge?: number }[] = [
    { id: "schema", label: "Schema", icon: Columns3, badge: unifiedSchema.length || undefined },
    { id: "files", label: "Files", icon: FileSpreadsheet, badge: sources.length || undefined },
    { id: "data", label: "Data", icon: Table2 },
    {
      id: "joins",
      label: "Joins",
      icon: Link2,
      badge: columnLinks.length || undefined,
    },
    {
      id: "taxonomy_errors",
      label: "Taxonomy Errors",
      icon: AlertTriangle,
      badge: totalViolations || undefined,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
              {tab.badge && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 text-[10px] font-bold text-primary">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}

        {activeTab === "data" && sources.length > 1 && (
          <>
            <div className="mx-2 h-5 w-px bg-border" />
            <div className="flex items-center gap-1">
              <button
                onClick={() => setActiveSourceFilter(null)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeSourceFilter === null
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All Files
              </button>
              {sources.map((src) => (
                <button
                  key={src.id}
                  onClick={() => setActiveSourceFilter(src.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeSourceFilter === src.id
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {src.fileName}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Schema view — unified schema across all files */}
      {activeTab === "schema" && (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Columns3 className="h-4 w-4" />
                  Dataset Schema
                </CardTitle>
                <CardDescription className="mt-1">
                  Unified column schema across {sources.length} file{sources.length !== 1 ? "s" : ""}
                  {" · "}
                  {sources.reduce((s, src) => s + (src.rowCount ?? 0), 0).toLocaleString()} total rows
                </CardDescription>
              </div>
              <Badge variant="secondary">
                {unifiedSchema.length} columns
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {unifiedSchema.length > 0 ? (
              <div className="overflow-x-auto rounded border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-3 py-2 text-left font-medium">Column</th>
                      <th className="px-3 py-2 text-left font-medium">Type</th>
                      <th className="px-3 py-2 text-left font-medium">Distinct</th>
                      <th className="px-3 py-2 text-left font-medium">Sample Values</th>
                      <th className="px-3 py-2 text-left font-medium">Settings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unifiedSchema.map((col) => {
                      const category = getColumnCategory(col.type);
                      const cs = columnSettings[col.name];
                      return (
                        <tr key={col.name} className="border-b last:border-0">
                          <td className="px-3 py-2 font-mono text-xs">
                            {col.original_name ?? col.name}
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant="secondary" className="text-xs">{col.type}</Badge>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {col.distinct_count?.toLocaleString() ?? "—"}
                          </td>
                          <td className="max-w-xs truncate px-3 py-2 text-xs text-muted-foreground">
                            {col.sample_values?.slice(0, 3).map(String).join(", ") ?? "—"}
                          </td>
                          <td className="px-3 py-2">
                            {category === "numeric" && (
                              <AggregationSelect
                                datasetId={datasetId}
                                columnName={col.name}
                                currentValue={cs?.aggregation ?? null}
                                onUpdated={(agg) =>
                                  updateColumnSetting(col.name, {
                                    aggregation: agg,
                                  })
                                }
                              />
                            )}
                            {category === "date" && (
                              <DateFormatSelect
                                datasetId={datasetId}
                                columnName={col.name}
                                currentFormat={cs?.displayFormat ?? null}
                                currentLocale={cs?.formatLocale ?? null}
                                sampleValue={
                                  col.sample_values?.[0]
                                    ? String(col.sample_values[0])
                                    : null
                                }
                                onUpdated={(fmt, loc) =>
                                  updateColumnSetting(col.name, {
                                    displayFormat: fmt,
                                    formatLocale: loc,
                                  })
                                }
                              />
                            )}
                            {category === "text" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => setTaxonomyDialogCol(col.name)}
                              >
                                <Settings2 className="mr-1 h-3 w-3" />
                                {taxonomyMap[col.name]
                                  ? "Edit Taxonomy"
                                  : "Taxonomy"}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No schema data available. Upload a file to get started.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Taxonomy dialog */}
      {taxonomyDialogCol && (
        <TaxonomyDialog
          datasetId={datasetId}
          dataSourceId={firstSourceId}
          columnName={taxonomyDialogCol}
          sampleValues={
            unifiedSchema
              .find((c) => c.name === taxonomyDialogCol)
              ?.sample_values?.map(String) ?? []
          }
          initialConfig={
            taxonomyMap[taxonomyDialogCol]
              ? buildTaxonomyConfig(taxonomyMap[taxonomyDialogCol])
              : null
          }
          open={!!taxonomyDialogCol}
          onOpenChange={(open) => {
            if (!open) setTaxonomyDialogCol(null);
          }}
          onSaved={(result) => {
            setTaxonomyMap((prev) => ({
              ...prev,
              [taxonomyDialogCol]: {
                ...(prev[taxonomyDialogCol] ?? {
                  id: result.taxonomy_id,
                  column_name: taxonomyDialogCol,
                  delimiter: "",
                  delimiter_mode: "global",
                  position_delimiters: null,
                  expected_levels: null,
                  level_definitions: [],
                  violation_mode: "flag",
                  data_source_id: firstSourceId,
                }),
                id: result.taxonomy_id,
                violation_count: result.violation_count,
              },
            }));
          }}
          onDeleted={() => {
            setTaxonomyMap((prev) => {
              const next = { ...prev };
              delete next[taxonomyDialogCol];
              return next;
            });
            setTaxonomyDialogCol(null);
          }}
        />
      )}

      {/* Files view — per-file details with actions */}
      {activeTab === "files" && (
        <div className="space-y-4">
          <OverlapSettings datasetId={datasetId} />
          {sources.map((source) => {
            const lastUpdated = new Date(
              source.lastUpdatedAt
            ).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            const isExpanded = expandedFiles.has(source.id);

            return (
              <Card key={source.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <FileSpreadsheet className="h-4 w-4" />
                        {source.fileName}
                      </CardTitle>
                      <CardDescription className="mt-1 font-mono text-xs">
                        {source.tableName}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {source.rowCount?.toLocaleString() ?? 0} rows
                      </Badge>
                      <Badge variant="secondary">
                        {source.schemaMeta.length} columns
                      </Badge>
                      <Badge variant="outline">{source.fileType}</Badge>
                      <Badge
                        variant="outline"
                        className="text-xs text-muted-foreground"
                      >
                        Updated {lastUpdated}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {source.ingestionStatus && source.ingestionStatus !== "ok" && (
                    <FileSchemaBadge
                      datasetId={datasetId}
                      sourceId={source.id}
                      status={source.ingestionStatus}
                      issues={(source.schemaIssues ?? []) as SchemaIssue[]}
                      storagePath={source.storagePath ?? null}
                      onStatusChange={() => window.location.reload()}
                    />
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs"
                      onClick={() =>
                        setExpandedFiles((prev) => {
                          const next = new Set(prev);
                          if (next.has(source.id)) next.delete(source.id);
                          else next.add(source.id);
                          return next;
                        })
                      }
                    >
                      {isExpanded ? (
                        <ChevronDown className="mr-1.5 h-3 w-3" />
                      ) : (
                        <ChevronRight className="mr-1.5 h-3 w-3" />
                      )}
                      {isExpanded ? "Hide Data" : "View Data"}
                    </Button>
                    <DataSourceActions
                      datasetId={datasetId}
                      sourceId={source.id}
                      sourceFileName={source.fileName}
                    />
                  </div>

                  {isExpanded && (
                    <div className="rounded-lg border">
                      <DataTableView
                        key={source.id}
                        datasetId={datasetId}
                        sourceId={source.id}
                        sourceName={source.fileName}
                        dateTimeFormats={dateTimeFormats}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Data view */}
      {activeTab === "data" && (
        <Card>
          <CardContent className="pt-6">
            <DataTableView
              key={activeSourceFilter ?? "all"}
              datasetId={datasetId}
              sourceId={activeSourceFilter ?? undefined}
              sourceName={
                activeSourceFilter
                  ? sources.find((s) => s.id === activeSourceFilter)?.fileName ?? datasetName
                  : `${datasetName} (All Files)`
              }
              dateTimeFormats={dateTimeFormats}
            />
          </CardContent>
        </Card>
      )}

      {/* Taxonomy Errors view */}
      {activeTab === "taxonomy_errors" && (
        <TaxonomyErrorsTab
          datasetId={datasetId}
          taxonomies={Object.values(taxonomyMap).filter((t) => t.id)}
          onOpenTaxonomyConfig={(colName) => {
            setTaxonomyDialogCol(colName);
          }}
        />
      )}

      {/* Joins view — node graph */}
      {activeTab === "joins" && (
        <JoinsNodeGraph
          datasetId={datasetId}
          datasetName={datasetName}
          sources={sources}
          columnLinks={columnLinks}
          connectedDatasets={connectedDatasets}
          excludedColumns={excludedColumns}
        />
      )}
    </div>
  );
}

// ─── Joins Node Graph ─────────────────────────────────────────────

interface PinPos { x: number; y: number }

function JoinsNodeGraph({
  datasetId,
  datasetName,
  sources,
  columnLinks,
  connectedDatasets,
  excludedColumns,
}: {
  datasetId: string;
  datasetName: string;
  sources: SourceInfo[];
  columnLinks: ColumnLink[];
  connectedDatasets: ConnectedDataset[];
  excludedColumns: ExcludedCol[];
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const pinMapRef = useRef<Map<string, PinPos>>(new Map());
  const [, forceRender] = useState(0);
  const [hoveredWire, setHoveredWire] = useState<string | null>(null);

  // Build unified schema for "this" dataset
  const colMap = new Map<string, { name: string; original_name?: string; type: string }>();
  for (const src of sources) {
    for (const col of src.schemaMeta ?? []) {
      if (!colMap.has(col.name)) colMap.set(col.name, col);
    }
  }
  const thisSchema = Array.from(colMap.values());
  const thisTotalRows = sources.reduce((s, src) => s + (src.rowCount ?? 0), 0);

  // Map sourceId → datasetId
  const sourceToDs = new Map<string, string>();
  for (const src of sources) sourceToDs.set(src.id, datasetId);

  // For connected datasets, we need to know which sources belong to them
  // Since column_links reference sourceIds, we figure out the mapping from the links
  for (const link of columnLinks) {
    if (!sourceToDs.has(link.source_a_id)) {
      for (const cd of connectedDatasets) {
        // We infer from the schema match
        sourceToDs.set(link.source_a_id, cd.id);
      }
    }
    if (!sourceToDs.has(link.source_b_id)) {
      for (const cd of connectedDatasets) {
        sourceToDs.set(link.source_b_id, cd.id);
      }
    }
  }

  // Dedupe links to dataset level
  const seen = new Set<string>();
  const dsLinks: {
    id: string;
    thisCol: string;
    otherDsId: string;
    otherCol: string;
    linkType: string;
  }[] = [];

  for (const link of columnLinks) {
    const dsA = sourceToDs.get(link.source_a_id);
    const dsB = sourceToDs.get(link.source_b_id);
    if (!dsA || !dsB) continue;

    const isALocal = dsA === datasetId;
    const localCol = isALocal ? link.source_a_col : link.source_b_col;
    const otherDsId = isALocal ? dsB : dsA;
    const otherCol = isALocal ? link.source_b_col : link.source_a_col;

    const key = `${localCol}::${otherDsId}::${otherCol}`;
    if (seen.has(key)) continue;
    seen.add(key);

    dsLinks.push({ id: link.id, thisCol: localCol, otherDsId, otherCol, linkType: link.link_type });
  }

  // Wire colors
  const wireColors = new Map<string, string>();
  dsLinks.forEach((link, i) => wireColors.set(link.id, WIRE_COLORS[i % WIRE_COLORS.length]));

  function getWireColorForCol(dsId: string, colName: string): string | null {
    const link = dsLinks.find((l) => {
      if (dsId === datasetId && l.thisCol === colName) return true;
      if (dsId === l.otherDsId && l.otherCol === colName) return true;
      return false;
    });
    return link ? (wireColors.get(link.id) ?? null) : null;
  }

  const excludedSet = new Set(excludedColumns.map((e) => `${e.datasetId}::${e.column}`));
  function isExcluded(dsId: string, colName: string): boolean {
    return excludedSet.has(`${dsId}::${colName}`);
  }

  // Pin keys use dataset-level IDs
  function pinKey(dsId: string, col: string) { return `jn::${dsId}::${col}`; }

  function bezier(x1: number, y1: number, x2: number, y2: number): string {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const cpOffset = Math.max(Math.min(dx, dy) * 0.5, 60);
    return `M ${x1} ${y1} C ${x1 + cpOffset} ${y1}, ${x2 - cpOffset} ${y2}, ${x2} ${y2}`;
  }

  function pickBestPins(dsA: string, colA: string, dsB: string, colB: string) {
    const candidates = [
      { from: pinMapRef.current.get(pinKey(dsA, colA)), to: pinMapRef.current.get(pinKey(dsB, colB)) },
      { from: pinMapRef.current.get(pinKey(dsA, colA)), to: pinMapRef.current.get(`${pinKey(dsB, colB)}-r`) },
      { from: pinMapRef.current.get(`${pinKey(dsA, colA)}-r`), to: pinMapRef.current.get(pinKey(dsB, colB)) },
      { from: pinMapRef.current.get(`${pinKey(dsA, colA)}-r`), to: pinMapRef.current.get(`${pinKey(dsB, colB)}-r`) },
    ];
    let best: { from: PinPos; to: PinPos } | null = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      if (!c.from || !c.to) continue;
      const dx = c.from.x - c.to.x;
      const dy = c.from.y - c.to.y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) { bestDist = dist; best = c as { from: PinPos; to: PinPos }; }
    }
    return best;
  }

  // Pin measurement
  const measurePins = useCallback(() => {
    if (!canvasRef.current) return;
    const cr = canvasRef.current.getBoundingClientRect();
    const map = new Map<string, PinPos>();
    canvasRef.current.querySelectorAll<HTMLElement>("[data-pin]").forEach((el) => {
      const key = el.dataset.pin!;
      const r = el.getBoundingClientRect();
      map.set(key, { x: r.left - cr.left + r.width / 2, y: r.top - cr.top + r.height / 2 });
    });
    pinMapRef.current = map;
    forceRender((n) => n + 1);
  }, []);

  useEffect(() => {
    const t = setTimeout(measurePins, 150);
    const ro = new ResizeObserver(measurePins);
    if (canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener("resize", measurePins);
    return () => { clearTimeout(t); ro.disconnect(); window.removeEventListener("resize", measurePins); };
  }, [measurePins]);

  if (columnLinks.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12">
          <Link2 className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No joins configured yet.</p>
          <Link href={`/datasets/${datasetId}/link`}>
            <Button size="sm">
              <Link2 className="mr-1.5 h-4 w-4" />
              Set Up Joins
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  // All nodes: "this" dataset + connected datasets
  const allNodes: {
    id: string;
    name: string;
    schema: { name: string; original_name?: string; type: string }[];
    totalRows: number;
    fileCount: number;
    isCurrent: boolean;
  }[] = [
    {
      id: datasetId,
      name: datasetName,
      schema: thisSchema,
      totalRows: thisTotalRows,
      fileCount: sources.length,
      isCurrent: true,
    },
    ...connectedDatasets.map((cd) => ({ ...cd, isCurrent: false })),
  ];

  const gridCols = Math.min(allNodes.length, 3);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {dsLinks.length} join{dsLinks.length !== 1 ? "s" : ""} connecting {allNodes.length} dataset{allNodes.length !== 1 ? "s" : ""}
        </p>
        <Link href={`/datasets/${datasetId}/link`}>
          <Button variant="outline" size="sm">
            <Pencil className="mr-1.5 h-4 w-4" />
            Edit Joins
          </Button>
        </Link>
      </div>

      {/* Join type explainer */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          { type: "inner", label: "Inner Join", desc: "Only rows that match in both", symbol: "∩" },
          { type: "left", label: "Left Join", desc: "All left + matching right", symbol: "⊇" },
          { type: "right", label: "Right Join", desc: "All right + matching left", symbol: "⊆" },
          { type: "full_outer", label: "Full Outer", desc: "All rows from both", symbol: "∪" },
        ] as const).map((jt) => {
          const count = dsLinks.filter((l) => l.linkType === jt.type).length;
          return (
            <div
              key={jt.type}
              className={`rounded-lg border p-3 ${count > 0 ? "border-primary/30 bg-primary/5" : "opacity-50"}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">{jt.label}</span>
                {count > 0 && <Badge variant="secondary" className="text-[10px]">{count}</Badge>}
              </div>
              <div className="my-1 flex items-center justify-center text-3xl font-light text-primary">{jt.symbol}</div>
              <p className="mt-1 text-[10px] text-muted-foreground">{jt.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Node graph */}
      <div
        ref={canvasRef}
        className="relative rounded-xl border bg-[repeating-radial-gradient(circle,hsl(var(--border)/0.1)_1px,transparent_1px)] bg-[length:20px_20px]"
        style={{ minHeight: 200 }}
      >
        {/* SVG wires */}
        <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible">
          {dsLinks.map((link) => {
            const bestPair = pickBestPins(datasetId, link.thisCol, link.otherDsId, link.otherCol);
            if (!bestPair) return null;
            const { from, to } = bestPair;
            const color = wireColors.get(link.id) ?? "#888";
            const isHovered = hoveredWire === link.id;
            return (
              <g key={link.id}>
                <path
                  d={bezier(from.x, from.y, to.x, to.y)}
                  stroke={color}
                  strokeWidth={isHovered ? 4 : 2.5}
                  fill="none"
                  opacity={isHovered ? 1 : 0.65}
                />
                <path
                  d={bezier(from.x, from.y, to.x, to.y)}
                  stroke={color}
                  strokeWidth={12}
                  fill="none"
                  opacity={0.05}
                />
              </g>
            );
          })}
        </svg>

        {/* Wire labels */}
        {dsLinks.map((link) => {
          const bestPair = pickBestPins(datasetId, link.thisCol, link.otherDsId, link.otherCol);
          if (!bestPair) return null;
          const { from: fromPos, to: toPos } = bestPair;
          const mx = (fromPos.x + toPos.x) / 2;
          const my = (fromPos.y + toPos.y) / 2;
          const color = wireColors.get(link.id) ?? "#888";
          return (
            <div
              key={`label-${link.id}`}
              className="absolute z-20 flex items-center rounded-full border bg-background px-2 py-0.5 text-[10px] font-medium shadow-sm transition-transform hover:scale-110 cursor-default"
              style={{ left: mx, top: my, transform: "translate(-50%, -50%)", borderColor: color, color }}
              onMouseEnter={() => setHoveredWire(link.id)}
              onMouseLeave={() => setHoveredWire(null)}
            >
              {JOIN_LABELS[link.linkType] ?? link.linkType}
            </div>
          );
        })}

        {/* Dataset nodes */}
        <div
          className="relative z-20 grid gap-8 p-6"
          style={{ gridTemplateColumns: `repeat(${gridCols}, 1fr)` }}
        >
          {allNodes.map((node) => (
            <div
              key={node.id}
              className={`rounded-xl border shadow-md overflow-hidden ${
                node.isCurrent ? "bg-card ring-2 ring-primary/30" : "bg-card"
              }`}
            >
              {/* Node header */}
              <div className={`flex items-center gap-2 border-b px-4 py-3 ${node.isCurrent ? "bg-primary/10" : "bg-muted/60"}`}>
                <Database className={`h-4 w-4 ${node.isCurrent ? "text-primary" : "text-muted-foreground"}`} />
                <span className="flex-1 truncate text-sm font-bold">{node.name}</span>
                {node.isCurrent && (
                  <Badge variant="default" className="text-[9px]">Current</Badge>
                )}
                <span className="text-[10px] text-muted-foreground">
                  {node.fileCount} file{node.fileCount !== 1 ? "s" : ""} &middot; {node.totalRows.toLocaleString()} rows
                </span>
                {!node.isCurrent && (
                  <Link href={`/datasets/${node.id}`}>
                    <Button variant="ghost" size="icon" className="h-6 w-6">
                      <Database className="h-3 w-3" />
                    </Button>
                  </Link>
                )}
              </div>

              {/* Columns */}
              <div>
                {node.schema.map((col) => {
                  if (col.name === "id" || col.name === "owner_id") return null;
                  const key = pinKey(node.id, col.name);
                  const wireColor = getWireColorForCol(node.id, col.name);
                  const excluded = isExcluded(node.id, col.name);
                  const isHoveredCol = dsLinks.some(
                    (l) =>
                      l.id === hoveredWire &&
                      ((node.id === datasetId && l.thisCol === col.name) ||
                        (node.id === l.otherDsId && l.otherCol === col.name))
                  );

                  return (
                    <div
                      key={col.name}
                      className={`relative flex items-center border-b last:border-0 transition-colors ${
                        isHoveredCol ? "bg-primary/10" : ""
                      } ${excluded ? "opacity-40" : ""}`}
                      style={{ height: 30 }}
                      title={excluded ? "Excluded from join output" : undefined}
                    >
                      {/* Left pin */}
                      <div data-pin={key} className="absolute z-30" style={{ left: -5, top: "50%", transform: "translateY(-50%)", width: 10, height: 10 }}>
                        <svg width={10} height={10}>
                          <circle cx={5} cy={5} r={4} fill={wireColor ?? "hsl(var(--background))"} stroke={wireColor ?? "hsl(var(--border))"} strokeWidth={1.5} />
                          {wireColor && <circle cx={5} cy={5} r={2} fill="white" />}
                        </svg>
                      </div>

                      <div className="flex flex-1 items-center gap-1 overflow-hidden pl-3 pr-1">
                        {excluded && (
                          <EyeOff className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        <span className={`flex-1 truncate font-mono text-[11px] ${excluded ? "line-through text-muted-foreground" : ""}`}>
                          {col.original_name ?? col.name}
                        </span>
                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[9px] text-muted-foreground">
                          {col.type}
                        </span>
                      </div>

                      {/* Right pin */}
                      <div data-pin={`${key}-r`} className="absolute z-30" style={{ right: -5, top: "50%", transform: "translateY(-50%)", width: 10, height: 10 }}>
                        <svg width={10} height={10}>
                          <circle cx={5} cy={5} r={4} fill={wireColor ?? "hsl(var(--background))"} stroke={wireColor ?? "hsl(var(--border))"} strokeWidth={1.5} />
                          {wireColor && <circle cx={5} cy={5} r={2} fill="white" />}
                        </svg>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Venn Diagram ─────────────────────────────────────────────────

function JoinDiagram({
  type,
  size = 48,
}: {
  type: "inner" | "left" | "right" | "full_outer";
  size?: number;
}) {
  const r = size * 0.3;
  const cx1 = size * 0.38;
  const cx2 = size * 0.62;
  const cy = size * 0.5;

  const fillA =
    type === "left" || type === "full_outer"
      ? "hsl(var(--primary) / 0.3)"
      : "transparent";
  const fillB =
    type === "right" || type === "full_outer"
      ? "hsl(var(--primary) / 0.3)"
      : "transparent";
  const fillIntersect = "hsl(var(--primary) / 0.5)";

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="mx-auto my-1">
      <defs>
        <clipPath id={`clip-a-${type}`}>
          <circle cx={cx1} cy={cy} r={r} />
        </clipPath>
      </defs>
      <circle cx={cx1} cy={cy} r={r} fill={fillA} />
      <circle cx={cx2} cy={cy} r={r} fill={fillB} />
      <circle cx={cx2} cy={cy} r={r} fill={fillIntersect} clipPath={`url(#clip-a-${type})`} />
      <circle cx={cx1} cy={cy} r={r} fill="none" stroke="hsl(var(--primary))" strokeWidth={1.5} />
      <circle cx={cx2} cy={cy} r={r} fill="none" stroke="hsl(var(--primary))" strokeWidth={1.5} />
      <text x={cx1 - r * 0.3} y={cy + 1} fontSize={size * 0.16} fill="hsl(var(--foreground))" textAnchor="middle" dominantBaseline="middle" fontWeight="bold">A</text>
      <text x={cx2 + r * 0.3} y={cy + 1} fontSize={size * 0.16} fill="hsl(var(--foreground))" textAnchor="middle" dominantBaseline="middle" fontWeight="bold">B</text>
    </svg>
  );
}
