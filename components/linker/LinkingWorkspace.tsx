"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import {
  Sparkles,
  Check,
  ArrowLeft,
  ArrowRight,
  X,
  Plus,
  Trash2,
  Loader2,
  Eye,
  EyeOff,
  Table2,
  Info,
  GripVertical,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";

// ─── Types ────────────────────────────────────────────────────────

interface ColumnMeta {
  name: string;
  original_name: string;
  type: string;
}

interface Source {
  id: string;
  file_name: string;
  table_name: string;
  schema_meta: ColumnMeta[];
  row_count: number;
}

interface DatasetInfo {
  id: string;
  name: string;
  sources: Source[];
}

interface ExistingLink {
  id: string;
  source_a_id: string;
  source_b_id: string;
  source_a_col: string;
  source_b_col: string;
  link_type: string;
  ai_confidence: number;
  ai_reasoning: string;
  excluded_columns?: { source_id: string; column: string }[];
}

interface WireLink {
  id: string;
  fromSourceId: string;
  fromCol: string;
  toSourceId: string;
  toCol: string;
  joinType: string;
  color: string;
}

interface PinXY {
  x: number;
  y: number;
  side: "left" | "right";
}

interface LinkingWorkspaceProps {
  currentDatasetId: string;
  datasets: DatasetInfo[];
  existingLinks: ExistingLink[];
}

// ─── Constants ────────────────────────────────────────────────────

const WIRE_COLORS = [
  "#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
];

const JOIN_INFO: Record<string, { label: string; desc: string; emoji: string }> = {
  inner: {
    label: "Inner Join",
    desc: "Only rows that match in both tables. Unmatched rows are excluded.",
    emoji: "∩",
  },
  left: {
    label: "Left Join",
    desc: "All rows from the left table, plus matching from the right. Unmatched right = NULL.",
    emoji: "⊇",
  },
  right: {
    label: "Right Join",
    desc: "All rows from the right table, plus matching from the left. Unmatched left = NULL.",
    emoji: "⊆",
  },
  full_outer: {
    label: "Full Outer",
    desc: "All rows from both tables. Where there's no match, the other side is NULL.",
    emoji: "∪",
  },
};

const PIN_RADIUS = 7;
const PIN_HIT_RADIUS = 24;

const NUMERIC_TYPES = new Set([
  "integer", "int", "int4", "int8", "bigint", "smallint",
  "numeric", "decimal", "real", "float", "float4", "float8",
  "double precision", "double", "number", "money",
]);

let _colorIdx = 0;
function nextColor(): string {
  return WIRE_COLORS[_colorIdx++ % WIRE_COLORS.length];
}

let _wireId = 0;
function nextWireId(): string {
  return `w-${++_wireId}-${Date.now()}`;
}

// ─── Component ────────────────────────────────────────────────────

export default function LinkingWorkspace({
  currentDatasetId,
  datasets,
  existingLinks,
}: LinkingWorkspaceProps) {
  const router = useRouter();

  // Auto-select datasets that are involved in existing joins
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const ids = new Set<string>([currentDatasetId]);
    // Build source→dataset lookup
    const srcToDs = new Map<string, string>();
    for (const ds of datasets) {
      for (const src of ds.sources) srcToDs.set(src.id, ds.id);
    }
    for (const link of existingLinks) {
      const dsA = srcToDs.get(link.source_a_id);
      const dsB = srcToDs.get(link.source_b_id);
      if (dsA) ids.add(dsA);
      if (dsB) ids.add(dsB);
    }
    return Array.from(ids);
  });

  // Initialize wires from existing saved joins so they show on the canvas
  // wireToLinkId maps wire ID → saved column_link ID (for deletion via API)
  const [wireToLinkId] = useState<Map<string, string>>(() => new Map());
  const [wires, setWires] = useState<WireLink[]>(() => {
    return existingLinks.map((link) => {
      const wId = nextWireId();
      wireToLinkId.set(wId, link.id);
      return {
        id: wId,
        fromSourceId: link.source_a_id,
        fromCol: link.source_a_col,
        toSourceId: link.source_b_id,
        toCol: link.source_b_col,
        joinType: link.link_type ?? "inner",
        color: nextColor(),
      };
    });
  });
  const [excludedCols, setExcludedCols] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const link of existingLinks) {
      for (const e of link.excluded_columns ?? []) {
        initial.add(`${e.source_id}::${e.column}`);
      }
    }
    return initial;
  });
  const [joinType, setJoinType] = useState(() => {
    if (existingLinks.length > 0 && existingLinks[0].link_type) {
      return existingLinks[0].link_type;
    }
    return "inner";
  });
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredJoinType, setHoveredJoinType] = useState<string | null>(null);

  // Preview
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [previewCols, setPreviewCols] = useState<string[]>([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Drag state
  const [dragFrom, setDragFrom] = useState<{ key: string; side: "left" | "right" } | null>(null);
  const [mouseXY, setMouseXY] = useState({ x: 0, y: 0 });
  const [nearestTarget, setNearestTarget] = useState<string | null>(null);

  // Numeric join warnings: dismissed wire IDs
  const [dismissedNumericWarnings, setDismissedNumericWarnings] = useState<Set<string>>(new Set());
  const [suppressAllNumericWarnings, setSuppressAllNumericWarnings] = useState(false);
  const [activeWarningWireId, setActiveWarningWireId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const pinMapRef = useRef<Map<string, PinXY>>(new Map());
  const [, forceRender] = useState(0);

  const selectedDatasets = selectedIds
    .map((id) => datasets.find((d) => d.id === id))
    .filter(Boolean) as DatasetInfo[];

  const leftDatasets = selectedDatasets.slice(0, 1);
  const rightDatasets = selectedDatasets.slice(1);

  const allSources = selectedDatasets.flatMap((d) =>
    d.sources.map((s) => ({ ...s, datasetId: d.id, datasetName: d.name }))
  );

  const availableToAdd = datasets.filter((d) => !selectedIds.includes(d.id));

  // Build unified dataset nodes: one node per dataset with merged schema
  interface UnifiedNode {
    datasetId: string;
    datasetName: string;
    repSourceId: string; // representative source ID (first source) used for pin keys
    totalRows: number;
    fileCount: number;
    files: { id: string; fileName: string; rowCount: number }[];
    schema: ColumnMeta[];
    colSourceMap: Map<string, string>; // col name → source ID that owns it
  }

  function buildUnifiedNodes(dsList: DatasetInfo[]): UnifiedNode[] {
    return dsList.map((ds) => {
      const colMap = new Map<string, ColumnMeta>();
      const colSrcMap = new Map<string, string>();
      for (const src of ds.sources) {
        for (const col of src.schema_meta ?? []) {
          if (!colMap.has(col.name)) {
            colMap.set(col.name, col);
            colSrcMap.set(col.name, src.id);
          }
        }
      }
      return {
        datasetId: ds.id,
        datasetName: ds.name,
        repSourceId: ds.sources[0]?.id ?? ds.id,
        totalRows: ds.sources.reduce((s, src) => s + (src.row_count ?? 0), 0),
        fileCount: ds.sources.length,
        files: ds.sources.map((s) => ({
          id: s.id,
          fileName: s.file_name,
          rowCount: s.row_count ?? 0,
        })),
        schema: Array.from(colMap.values()),
        colSourceMap: colSrcMap,
      };
    });
  }

  const leftNodes = buildUnifiedNodes(leftDatasets);
  const rightNodes = buildUnifiedNodes(rightDatasets);
  const allNodes = [...leftNodes, ...rightNodes];

  // Map from dataset ID → representative source ID for quick lookup
  const dsRepMap = new Map(allNodes.map((n) => [n.datasetId, n.repSourceId]));
  // Map from any source ID → representative source ID for the dataset
  const sourceToRep = new Map<string, string>();
  for (const ds of selectedDatasets) {
    const rep = ds.sources[0]?.id ?? ds.id;
    for (const src of ds.sources) {
      sourceToRep.set(src.id, rep);
    }
  }

  // Build a lookup: (any source ID, col name) → pin source ID
  // Pins are keyed by colSourceMap entry, which is the first source that has the column
  const colPinSource = useRef(new Map<string, string>());
  colPinSource.current.clear();
  for (const node of allNodes) {
    for (const src of datasets.find((d) => d.id === node.datasetId)?.sources ?? []) {
      for (const col of src.schema_meta ?? []) {
        const pinSrc = node.colSourceMap.get(col.name) ?? node.repSourceId;
        colPinSource.current.set(`${src.id}::${col.name}`, pinSrc);
      }
    }
  }

  // On mount, remap wire source IDs to match pin keys (existing links may reference non-primary sources)
  const didRemap = useRef(false);
  useEffect(() => {
    if (didRemap.current || colPinSource.current.size === 0) return;
    didRemap.current = true;
    setWires((prev) => {
      if (prev.length === 0) return prev;
      const remapped = prev.map((w) => ({
        ...w,
        fromSourceId: colPinSource.current.get(`${w.fromSourceId}::${w.fromCol}`) ?? w.fromSourceId,
        toSourceId: colPinSource.current.get(`${w.toSourceId}::${w.toCol}`) ?? w.toSourceId,
      }));
      const changed = remapped.some((r, i) =>
        r.fromSourceId !== prev[i].fromSourceId || r.toSourceId !== prev[i].toSourceId
      );
      return changed ? remapped : prev;
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Pin measurement ──────────────────────────────────────────

  const measurePins = useCallback(() => {
    if (!canvasRef.current) return;
    const cr = canvasRef.current.getBoundingClientRect();
    const map = new Map<string, PinXY>();
    canvasRef.current.querySelectorAll<HTMLElement>("[data-pin]").forEach((el) => {
      const key = el.dataset.pin!;
      const side = el.dataset.pinSide as "left" | "right";
      const r = el.getBoundingClientRect();
      map.set(key, {
        x: r.left - cr.left + r.width / 2,
        y: r.top - cr.top + r.height / 2,
        side,
      });
    });
    pinMapRef.current = map;
    forceRender((n) => n + 1);
  }, []);

  useEffect(() => {
    measurePins();
    const ro = new ResizeObserver(measurePins);
    if (canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener("resize", measurePins);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measurePins);
    };
  }, [measurePins]);

  useEffect(() => {
    const t = setTimeout(measurePins, 80);
    return () => clearTimeout(t);
  }, [selectedIds, measurePins, wires.length]);

  // ─── Drag & drop ──────────────────────────────────────────────

  function pinKey(sourceId: string, col: string) {
    return `${sourceId}::${col}`;
  }

  function handlePinDown(e: React.MouseEvent, sourceId: string, col: string, side: "left" | "right") {
    e.preventDefault();
    e.stopPropagation();
    const key = pinKey(sourceId, col);
    setDragFrom({ key, side });
    if (canvasRef.current) {
      const cr = canvasRef.current.getBoundingClientRect();
      setMouseXY({ x: e.clientX - cr.left, y: e.clientY - cr.top });
    }
  }

  useEffect(() => {
    if (!dragFrom) return;

    function onMove(e: MouseEvent) {
      if (!canvasRef.current) return;
      const cr = canvasRef.current.getBoundingClientRect();
      const mx = e.clientX - cr.left;
      const my = e.clientY - cr.top;
      setMouseXY({ x: mx, y: my });

      let closest: string | null = null;
      let closestDist = PIN_HIT_RADIUS;

      pinMapRef.current.forEach((pos, key) => {
        if (pos.side === dragFrom!.side) return;
        const dx = pos.x - mx;
        const dy = pos.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < closestDist) {
          closestDist = dist;
          closest = key;
        }
      });

      setNearestTarget(closest);
    }

    function onUp() {
      if (nearestTarget && dragFrom) {
        const [fromSrc, fromCol] = dragFrom.key.split("::");
        const [toSrc, toCol] = nearestTarget.split("::");

        if (fromSrc && fromCol && toSrc && toCol) {
          const dup = wires.some(
            (w) =>
              (w.fromSourceId === fromSrc && w.fromCol === fromCol &&
                w.toSourceId === toSrc && w.toCol === toCol) ||
              (w.fromSourceId === toSrc && w.fromCol === toCol &&
                w.toSourceId === fromSrc && w.toCol === fromCol)
          );

          if (!dup) {
            const isFromLeft = dragFrom.side === "left";
            setWires((prev) => [
              ...prev,
              {
                id: nextWireId(),
                fromSourceId: isFromLeft ? fromSrc : toSrc,
                fromCol: isFromLeft ? fromCol : toCol,
                toSourceId: isFromLeft ? toSrc : fromSrc,
                toCol: isFromLeft ? toCol : fromCol,
                joinType,
                color: nextColor(),
              },
            ]);
          }
        }
      }

      setDragFrom(null);
      setNearestTarget(null);
    }

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragFrom, nearestTarget, joinType]);

  // ─── Column exclusion ─────────────────────────────────────────

  function toggleCol(sourceId: string, col: string) {
    const key = pinKey(sourceId, col);
    setExcludedCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function isExcluded(sourceId: string, col: string) {
    return excludedCols.has(pinKey(sourceId, col));
  }

  // ─── Dataset management ───────────────────────────────────────

  function addDataset(id: string) {
    if (!id || selectedIds.includes(id)) return;
    setSelectedIds((prev) => [...prev, id]);
  }

  function removeDataset(id: string) {
    if (id === currentDatasetId) return;
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    const removedSources = new Set(
      datasets.find((d) => d.id === id)?.sources.map((s) => s.id) ?? []
    );
    setWires((prev) =>
      prev.filter(
        (w) =>
          !removedSources.has(w.fromSourceId) &&
          !removedSources.has(w.toSourceId)
      )
    );
  }

  // ─── Preview ──────────────────────────────────────────────────

  async function loadPreview() {
    if (wires.length === 0) return;
    setPreviewLoading(true);
    setShowPreview(true);
    try {
      const res = await fetch(`/api/datasets/${currentDatasetId}/join-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wires: wires.map((w) => ({
            fromSourceId: w.fromSourceId,
            fromCol: w.fromCol,
            toSourceId: w.toSourceId,
            toCol: w.toCol,
            joinType: w.joinType,
          })),
          excludedColumns: Array.from(excludedCols).map((key) => {
            const [source_id, column] = key.split("::");
            return { source_id, column };
          }),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Preview failed");
        return;
      }
      setPreviewRows(data.rows ?? []);
      setPreviewCols(data.columns ?? []);
      setPreviewTotal(data.totalRows ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setPreviewLoading(false);
    }
  }

  // ─── AI ───────────────────────────────────────────────────────

  async function handleAnalyze() {
    if (selectedIds.length < 2) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await fetch(`/api/datasets/${currentDatasetId}/analyze-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetDatasetId: selectedIds.filter((x) => x !== currentDatasetId)[0],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Analysis failed");
        return;
      }
      const candidates = data.join_candidates ?? [];
      const newWires: WireLink[] = candidates.map(
        (jc: {
          source_a_id: string;
          source_a_column: string;
          source_b_id: string;
          source_b_column: string;
          suggested_join_type: string;
        }) => ({
          id: nextWireId(),
          fromSourceId: jc.source_a_id,
          fromCol: jc.source_a_column,
          toSourceId: jc.source_b_id,
          toCol: jc.source_b_column,
          joinType: jc.suggested_join_type ?? "inner",
          color: nextColor(),
        })
      );
      setWires((prev) => [...prev, ...newWires]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  // ─── Save ─────────────────────────────────────────────────────

  async function handleSave() {
    if (wires.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const links = wires.map((w) => ({
        source_a_id: w.fromSourceId,
        source_a_column: w.fromCol,
        source_b_id: w.toSourceId,
        source_b_column: w.toCol,
        join_type: w.joinType,
      }));
      const excluded = Array.from(excludedCols).map((key) => {
        const [sourceId, col] = key.split("::");
        return { source_id: sourceId, column: col };
      });
      const res = await fetch(`/api/datasets/${currentDatasetId}/create-view`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links, excludedColumns: excluded }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Save failed");
        return;
      }
      router.push(`/datasets/${currentDatasetId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveExisting(linkId: string) {
    try {
      await fetch(`/api/datasets/${currentDatasetId}/create-view`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkId }),
      });
      router.refresh();
    } catch {
      /* ignore */
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────

  // Look up dataset name for any source ID across ALL datasets (not just selected)
  const allDsSources = datasets.flatMap((d) =>
    d.sources.map((s) => ({ ...s, datasetName: d.name }))
  );

  function getSourceLabel(sourceId: string): string {
    const src = allDsSources.find((s) => s.id === sourceId);
    return src?.datasetName ?? src?.file_name ?? sourceId.slice(0, 8);
  }

  function getWireColorForPin(sourceId: string, col: string): string | null {
    const w = wires.find(
      (wire) =>
        (wire.fromSourceId === sourceId && wire.fromCol === col) ||
        (wire.toSourceId === sourceId && wire.toCol === col)
    );
    return w?.color ?? null;
  }

  function isNumericWire(w: WireLink): boolean {
    if (isExcluded(w.fromSourceId, w.fromCol) || isExcluded(w.toSourceId, w.toCol)) {
      return false;
    }
    const fromSrc = allSources.find((s) => s.id === w.fromSourceId);
    const toSrc = allSources.find((s) => s.id === w.toSourceId);
    if (!fromSrc || !toSrc) return false;
    const fromCol = (fromSrc.schema_meta ?? []).find((c) => c.name === w.fromCol);
    const toCol = (toSrc.schema_meta ?? []).find((c) => c.name === w.toCol);
    if (!fromCol || !toCol) return false;
    return (
      NUMERIC_TYPES.has(fromCol.type.toLowerCase()) &&
      NUMERIC_TYPES.has(toCol.type.toLowerCase())
    );
  }

  function wireHasWarning(w: WireLink): boolean {
    if (suppressAllNumericWarnings) return false;
    if (dismissedNumericWarnings.has(w.id)) return false;
    return isNumericWire(w);
  }

  function wireShowPlus(w: WireLink): boolean {
    if (!isNumericWire(w)) return false;
    if (suppressAllNumericWarnings) return true;
    return dismissedNumericWarnings.has(w.id);
  }

  function dismissWarning(wireId: string, suppressAll: boolean) {
    setDismissedNumericWarnings((prev) => new Set(prev).add(wireId));
    if (suppressAll) setSuppressAllNumericWarnings(true);
    setActiveWarningWireId(null);
  }

  // ─── Wire path helper ────────────────────────────────────────

  function bezier(x1: number, y1: number, x2: number, y2: number): string {
    const dx = Math.abs(x2 - x1);
    const cpOffset = Math.max(dx * 0.5, 60);
    return `M ${x1} ${y1} C ${x1 + cpOffset} ${y1}, ${x2 - cpOffset} ${y2}, ${x2} ${y2}`;
  }

  // ─── Node renderer (dataset-level) ──────────────────────────

  function DatasetNode({
    node,
    side,
  }: {
    node: UnifiedNode;
    side: "left" | "right";
  }) {
    const cols = node.schema.filter((c) => c.name !== "id" && c.name !== "owner_id");

    return (
      <div className="relative rounded-xl border bg-card shadow-sm overflow-hidden">
        {/* Dataset header */}
        <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 rounded-t-xl">
          <GripVertical className="h-3.5 w-3.5 text-muted-foreground/40" />
          <span className="flex-1 truncate text-xs font-bold">
            {node.datasetName}
          </span>
          <Badge variant="secondary" className="text-[10px]">
            {node.fileCount} file{node.fileCount !== 1 ? "s" : ""}
          </Badge>
          <span className="text-[10px] text-muted-foreground">
            {node.totalRows.toLocaleString()} rows
          </span>
        </div>

        {/* Files list (compact) */}
        {node.fileCount > 1 && (
          <div className="border-b bg-muted/20 px-3 py-1.5">
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              {node.files.map((f) => (
                <span key={f.id} className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Table2 className="h-2.5 w-2.5" />
                  {f.fileName}
                  <span className="text-[9px] opacity-60">({f.rowCount})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Unified schema columns */}
        <div className="relative">
          {cols.map((col) => {
            const srcId = node.colSourceMap.get(col.name) ?? node.repSourceId;
            const key = pinKey(srcId, col.name);
            const wireColor = getWireColorForPin(srcId, col.name);
            const excluded = isExcluded(srcId, col.name);
            const isDragOrigin = dragFrom?.key === key;
            const isTarget = nearestTarget === key;

            return (
              <div
                key={col.name}
                className={`group relative flex items-center border-b last:border-0 ${
                  excluded ? "opacity-30" : ""
                } ${isDragOrigin ? "bg-primary/10" : ""} ${isTarget ? "bg-green-50 dark:bg-green-950/30" : ""}`}
                style={{ height: 32 }}
              >
                {/* LEFT-side pin (for right-panel nodes) */}
                {side === "right" && (
                  <div
                    data-pin={key}
                    data-pin-side="right"
                    className="absolute z-30 cursor-crosshair"
                    style={{
                      left: -PIN_RADIUS,
                      top: "50%",
                      transform: "translateY(-50%)",
                      width: PIN_RADIUS * 2,
                      height: PIN_RADIUS * 2,
                    }}
                    onMouseDown={(e) => handlePinDown(e, srcId, col.name, "right")}
                  >
                    <svg width={PIN_RADIUS * 2} height={PIN_RADIUS * 2}>
                      <circle
                        cx={PIN_RADIUS}
                        cy={PIN_RADIUS}
                        r={PIN_RADIUS - 1}
                        fill={wireColor ?? (isTarget ? "#22c55e" : isDragOrigin ? "hsl(var(--primary))" : "hsl(var(--background))")}
                        stroke={wireColor ?? (isTarget ? "#22c55e" : "hsl(var(--border))")}
                        strokeWidth={2}
                      />
                      {wireColor && (
                        <circle cx={PIN_RADIUS} cy={PIN_RADIUS} r={3} fill="white" />
                      )}
                    </svg>
                  </div>
                )}

                {/* Column label */}
                <div className={`flex flex-1 items-center gap-1.5 overflow-hidden ${side === "right" ? "pl-4 pr-2" : "pl-2 pr-4"}`}>
                  <span className={`flex-1 truncate font-mono text-[11px] ${excluded ? "line-through" : ""}`}>
                    {col.original_name ?? col.name}
                  </span>
                  <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[9px] text-muted-foreground">
                    {col.type}
                  </span>
                  <button
                    className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                    onClick={() => toggleCol(srcId, col.name)}
                    title={excluded ? "Include column" : "Exclude column"}
                  >
                    {excluded ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </button>
                </div>

                {/* RIGHT-side pin (for left-panel nodes) */}
                {side === "left" && (
                  <div
                    data-pin={key}
                    data-pin-side="left"
                    className="absolute z-30 cursor-crosshair"
                    style={{
                      right: -PIN_RADIUS,
                      top: "50%",
                      transform: "translateY(-50%)",
                      width: PIN_RADIUS * 2,
                      height: PIN_RADIUS * 2,
                    }}
                    onMouseDown={(e) => handlePinDown(e, srcId, col.name, "left")}
                  >
                    <svg width={PIN_RADIUS * 2} height={PIN_RADIUS * 2}>
                      <circle
                        cx={PIN_RADIUS}
                        cy={PIN_RADIUS}
                        r={PIN_RADIUS - 1}
                        fill={wireColor ?? (isTarget ? "#22c55e" : isDragOrigin ? "hsl(var(--primary))" : "hsl(var(--background))")}
                        stroke={wireColor ?? (isTarget ? "#22c55e" : "hsl(var(--border))")}
                        strokeWidth={2}
                      />
                      {wireColor && (
                        <circle cx={PIN_RADIUS} cy={PIN_RADIUS} r={3} fill="white" />
                      )}
                    </svg>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────

  const hasEnoughDatasets = selectedDatasets.length >= 2;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/datasets/${currentDatasetId}`}>
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Join Data</h1>
            <p className="text-sm text-muted-foreground">
              Drag from a pin on the right edge to a pin on the left edge to connect columns
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasEnoughDatasets && (
            <Button variant="outline" size="sm" onClick={handleAnalyze} disabled={analyzing}>
              {analyzing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
              {analyzing ? "Analyzing…" : "AI Suggest"}
            </Button>
          )}
          {wires.length > 0 && (
            <>
              <Button variant="outline" size="sm" onClick={loadPreview} disabled={previewLoading}>
                {previewLoading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Table2 className="mr-1.5 h-4 w-4" />}
                Preview
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}
                Save {wires.length} Join{wires.length !== 1 && "s"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Dataset selector */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground">Datasets:</span>
        {selectedDatasets.map((ds, idx) => (
          <div
            key={ds.id}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 shadow-sm ${
              idx === 0 ? "bg-blue-50 dark:bg-blue-950/30" : "bg-green-50 dark:bg-green-950/30"
            }`}
          >
            <span className={`text-[10px] font-bold uppercase ${idx === 0 ? "text-blue-500" : "text-green-500"}`}>
              {idx === 0 ? "LEFT" : "RIGHT"}
            </span>
            <span className="text-sm font-medium">{ds.name}</span>
            <span className="text-[10px] text-muted-foreground">
              {ds.sources.length} file{ds.sources.length !== 1 && "s"}
            </span>
            {ds.id !== currentDatasetId && (
              <button
                onClick={() => removeDataset(ds.id)}
                className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
        {availableToAdd.length > 0 && (
          <Select
            className="h-7 w-48 text-xs"
            value=""
            onChange={(e) => {
              addDataset(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">+ Add dataset to right…</option>
            {availableToAdd.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
        )}
      </div>

      {/* Join type & controls */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
          {Object.entries(JOIN_INFO).map(([key, info]) => (
            <button
              key={key}
              onClick={() => setJoinType(key)}
              onMouseEnter={() => setHoveredJoinType(key)}
              onMouseLeave={() => setHoveredJoinType(null)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                joinType === key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="mr-1">{info.emoji}</span>
              {info.label}
            </button>
          ))}
        </div>

        {hoveredJoinType && (
          <div className="flex items-start gap-1.5 rounded-lg border bg-blue-100 px-3 py-2 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-300">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{JOIN_INFO[hoveredJoinType].desc}</span>
          </div>
        )}

        <div className="flex-1" />

        {wires.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-destructive"
            onClick={() => { setWires([]); setShowPreview(false); }}
          >
            Clear all
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ═══════════════════ NODE CANVAS ═══════════════════ */}
      {hasEnoughDatasets && (
        <div
          ref={canvasRef}
          className="relative rounded-xl border bg-[repeating-linear-gradient(0deg,transparent,transparent_19px,hsl(var(--border)/0.15)_19px,hsl(var(--border)/0.15)_20px),repeating-linear-gradient(90deg,transparent,transparent_19px,hsl(var(--border)/0.15)_19px,hsl(var(--border)/0.15)_20px)]"
          style={{
            minHeight: 400,
            userSelect: dragFrom ? "none" : undefined,
            cursor: dragFrom ? "crosshair" : undefined,
          }}
        >
          {/* SVG wire layer */}
          <svg className="absolute inset-0 z-10 h-full w-full overflow-visible" style={{ pointerEvents: "none" }}>
            {/* Existing wires */}
            {wires.map((w) => {
              const fromPos = pinMapRef.current.get(pinKey(w.fromSourceId, w.fromCol));
              const toPos = pinMapRef.current.get(pinKey(w.toSourceId, w.toCol));
              if (!fromPos || !toPos) return null;

              const midX = (fromPos.x + toPos.x) / 2;
              const midY = (fromPos.y + toPos.y) / 2;
              const showWarn = wireHasWarning(w);
              const showPlus = wireShowPlus(w);

              return (
                <g key={w.id}>
                  <path
                    d={bezier(fromPos.x, fromPos.y, toPos.x, toPos.y)}
                    stroke={showWarn ? "#f59e0b" : w.color}
                    strokeWidth={3}
                    fill="none"
                    opacity={0.8}
                  />
                  <path
                    d={bezier(fromPos.x, fromPos.y, toPos.x, toPos.y)}
                    stroke={showWarn ? "#f59e0b" : w.color}
                    strokeWidth={8}
                    fill="none"
                    opacity={0.08}
                  />

                  {/* Plus badge after dismissal (SVG only, no interaction needed) */}
                  {showPlus && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <circle r={10} fill="hsl(var(--background))" stroke={w.color} strokeWidth={1.5} />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={14}
                        fontWeight="bold"
                        fill={w.color}
                      >
                        +
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Dragging wire */}
            {dragFrom && (() => {
              const from = pinMapRef.current.get(dragFrom.key);
              if (!from) return null;
              return (
                <path
                  d={bezier(
                    dragFrom.side === "left" ? from.x : mouseXY.x,
                    dragFrom.side === "left" ? from.y : mouseXY.y,
                    dragFrom.side === "left" ? mouseXY.x : from.x,
                    dragFrom.side === "left" ? mouseXY.y : from.y,
                  )}
                  stroke={nearestTarget ? "#22c55e" : "hsl(var(--primary))"}
                  strokeWidth={2.5}
                  strokeDasharray={nearestTarget ? "0" : "8 5"}
                  fill="none"
                  opacity={0.7}
                />
              );
            })()}
          </svg>

          {/* Warning badges as HTML (rendered outside SVG for reliable click handling) */}
          {wires.map((w) => {
            if (!wireHasWarning(w)) return null;
            const fromPos = pinMapRef.current.get(pinKey(w.fromSourceId, w.fromCol));
            const toPos = pinMapRef.current.get(pinKey(w.toSourceId, w.toCol));
            if (!fromPos || !toPos) return null;
            const mx = (fromPos.x + toPos.x) / 2;
            const my = (fromPos.y + toPos.y) / 2;
            return (
              <button
                key={`warn-${w.id}`}
                className="absolute z-30 flex h-6 w-6 items-center justify-center rounded-full border-2 border-amber-400 bg-white shadow-sm transition-transform hover:scale-110 dark:bg-zinc-900"
                style={{ left: mx - 12, top: my - 12 }}
                onClick={() => setActiveWarningWireId(w.id)}
                title="Numeric column warning — click for details"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              </button>
            );
          })}

          {/* Numeric join warning popup */}
          {activeWarningWireId && (() => {
            const w = wires.find((wire) => wire.id === activeWarningWireId);
            if (!w) return null;
            const fromPos = pinMapRef.current.get(pinKey(w.fromSourceId, w.fromCol));
            const toPos = pinMapRef.current.get(pinKey(w.toSourceId, w.toCol));
            if (!fromPos || !toPos) return null;
            const popX = (fromPos.x + toPos.x) / 2;
            const popY = (fromPos.y + toPos.y) / 2;

            return (
              <div
                className="absolute z-50 w-72 rounded-lg border border-amber-300 bg-amber-50 p-3 shadow-lg dark:border-amber-700 dark:bg-amber-950/90"
                style={{
                  left: popX,
                  top: popY + 20,
                  transform: "translateX(-50%)",
                }}
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-amber-800 dark:text-amber-200">
                      Numeric column join
                    </p>
                    <p className="text-amber-700 dark:text-amber-300">
                      Both <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">{w.fromCol}</code> and{" "}
                      <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">{w.toCol}</code> are
                      numeric. When joined, matching rows will combine and numeric
                      values may be aggregated (summed). We recommend{" "}
                      <strong>excluding one side&apos;s numeric column</strong> from the
                      output to prevent unintended addition.
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400">
                        <input
                          type="checkbox"
                          id={`suppress-${w.id}`}
                          className="h-3 w-3 rounded border-amber-400"
                        />
                        Don&apos;t show this again
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          className="rounded px-2 py-1 text-[10px] font-medium text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900"
                          onClick={() => setActiveWarningWireId(null)}
                        >
                          Cancel
                        </button>
                        <button
                          className="rounded bg-amber-600 px-2 py-1 text-[10px] font-medium text-white hover:bg-amber-700"
                          onClick={() => {
                            const cb = document.getElementById(`suppress-${w.id}`) as HTMLInputElement | null;
                            dismissWarning(w.id, cb?.checked ?? false);
                          }}
                        >
                          Got it
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Two-panel layout */}
          <div className="relative z-20 grid grid-cols-[1fr_120px_1fr] gap-0 p-6">
            {/* LEFT panel */}
            <div className="space-y-4 pr-4">
              <div className="flex items-center gap-2 pb-1">
                <div className="h-2 w-2 rounded-full bg-blue-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {leftNodes[0]?.datasetName ?? "Left"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  Pins on right edge →
                </span>
              </div>
              {leftNodes.map((node) => (
                <DatasetNode key={node.datasetId} node={node} side="left" />
              ))}
            </div>

            {/* CENTER channel — connection zone */}
            <div className="flex items-center justify-center">
              <div className="flex flex-col items-center gap-1 text-muted-foreground/30">
                <ArrowRight className="h-5 w-5" />
                <span className="text-[9px] font-medium">drag</span>
              </div>
            </div>

            {/* RIGHT panel */}
            <div className="space-y-4 pl-4">
              <div className="flex items-center gap-2 pb-1">
                <span className="text-[10px] text-muted-foreground">
                  ← Pins on left edge
                </span>
                <div className="h-2 w-2 rounded-full bg-green-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-green-600 dark:text-green-400">
                  {rightNodes.map((n) => n.datasetName).join(", ") || "Right"}
                </span>
              </div>
              {rightNodes.map((node) => (
                <DatasetNode key={node.datasetId} node={node} side="right" />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!hasEnoughDatasets && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-12 text-center">
          <Plus className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Add a second dataset above to start connecting columns.
          </p>
        </div>
      )}

      {/* ═══════════════════ CONNECTIONS ═══════════════════ */}
      {wires.length > 0 && (
        <div className="space-y-1.5">
          <h2 className="text-xs font-medium text-muted-foreground">
            Connections ({wires.length})
          </h2>
          {wires.map((w) => {
            const isSaved = wireToLinkId.has(w.id);
            return (
              <div key={w.id} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                <span
                  className="inline-block h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: w.color }}
                />
                {isSaved && (
                  <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    saved
                  </span>
                )}
                <Badge variant="secondary">{getSourceLabel(w.fromSourceId)}</Badge>
                <code className={`inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs ${isExcluded(w.fromSourceId, w.fromCol) ? "line-through opacity-50" : ""}`}>
                  {isExcluded(w.fromSourceId, w.fromCol) && <EyeOff className="h-2.5 w-2.5 text-muted-foreground" />}
                  {w.fromCol}
                </code>
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                <Badge variant="secondary">{getSourceLabel(w.toSourceId)}</Badge>
                <code className={`inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs ${isExcluded(w.toSourceId, w.toCol) ? "line-through opacity-50" : ""}`}>
                  {isExcluded(w.toSourceId, w.toCol) && <EyeOff className="h-2.5 w-2.5 text-muted-foreground" />}
                  {w.toCol}
                </code>
                <select
                  className="h-6 rounded border bg-transparent px-1 text-[10px]"
                  value={w.joinType}
                  onChange={(e) =>
                    setWires((prev) =>
                      prev.map((x) => (x.id === w.id ? { ...x, joinType: e.target.value } : x))
                    )
                  }
                >
                  {Object.entries(JOIN_INFO).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <div className="flex-1" />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-destructive"
                  onClick={() => {
                    if (isSaved) {
                      const linkId = wireToLinkId.get(w.id);
                      if (linkId) handleRemoveExisting(linkId);
                      wireToLinkId.delete(w.id);
                    }
                    setWires((prev) => prev.filter((x) => x.id !== w.id));
                  }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Preview */}
      {showPreview && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Table2 className="h-4 w-4" />
              Join Preview
              {previewTotal > 0 && (
                <span className="text-xs font-normal text-muted-foreground">
                  ({previewTotal.toLocaleString()} total rows, showing first 20)
                </span>
              )}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setShowPreview(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          {previewLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : previewRows.length === 0 ? (
            <div className="rounded border py-8 text-center text-sm text-muted-foreground">
              No matching rows — check your join keys.
            </div>
          ) : (
            <div className="overflow-auto rounded border" style={{ maxHeight: "50vh" }}>
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr>
                    {previewCols.map((col, ci) => (
                      <th key={ci} className="whitespace-nowrap border-b px-3 py-2 text-left font-medium">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, i) => (
                    <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                      {previewCols.map((col, ci) => (
                        <td key={ci} className="max-w-xs truncate px-3 py-1.5">
                          {row[col] != null ? (
                            String(row[col])
                          ) : (
                            <span className="italic text-muted-foreground/50">NULL</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
