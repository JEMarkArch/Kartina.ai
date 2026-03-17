"use client";

import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useClient } from "@/components/providers/ClientProvider";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Database,
  Link2,
  FileSpreadsheet,
  Rows3,
  MessageSquare,
  Loader2,
  Send,
  Bot,
  User as UserIcon,
  BarChart3,
  ExternalLink,
  Pencil,
  File,
  EyeOff,
} from "lucide-react";
import DataGrid, { type DataGridColumn } from "@/components/ui/data-grid";

// ─── Types ────────────────────────────────────────────────────────

interface DatasetInfo {
  id: string;
  name: string;
  fileCount: number;
  files: { id: string; fileName: string; rowCount: number }[];
  schema: { name: string; original_name?: string; type: string }[];
  totalRows: number;
}

interface DatasetLink {
  id: string;
  datasetAId: string;
  datasetBId: string;
  colA: string;
  colB: string;
  linkType: string;
}

interface Stats {
  totalDatasets: number;
  totalSources: number;
  totalLinks: number;
  totalRows: number;
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

interface PinPos {
  x: number;
  y: number;
}

// ─── Constants ────────────────────────────────────────────────────

const WIRE_COLORS = [
  "#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
];

const JOIN_LABELS: Record<string, string> = {
  inner: "Inner", left: "Left", right: "Right", full_outer: "Full Outer",
};

// ─── Component ────────────────────────────────────────────────────

export default function DataLakeView({ userId }: { userId: string }) {
  const { currentClient } = useClient();

  const [stats, setStats] = useState<Stats | null>(null);
  const [datasetInfos, setDatasetInfos] = useState<DatasetInfo[]>([]);
  const [datasetLinks, setDatasetLinks] = useState<DatasetLink[]>([]);
  const [excludedColumns, setExcludedColumns] = useState<{ datasetId: string; column: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Chat
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Preview
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [previewCols, setPreviewCols] = useState<string[]>([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Node graph
  const canvasRef = useRef<HTMLDivElement>(null);
  const pinMapRef = useRef<Map<string, PinPos>>(new Map());
  const [, forceRender] = useState(0);
  const [hoveredWire, setHoveredWire] = useState<string | null>(null);

  // ─── Data fetch ────────────────────────────────────────────────

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/datalake", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        setStats(data.stats);
        setDatasetInfos(data.datasetInfos ?? []);
        setDatasetLinks(data.datasetLinks ?? []);
        setExcludedColumns(data.excludedColumns ?? []);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          console.error("Failed to load datalake:", err);
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  // ─── Auto-load preview when joins exist ─────────────────────
  useEffect(() => {
    if (loading || datasetLinks.length === 0) return;
    loadPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, datasetLinks.length]);

  // ─── Pin measurement ──────────────────────────────────────────

  const measurePins = useCallback(() => {
    if (!canvasRef.current) return;
    const cr = canvasRef.current.getBoundingClientRect();
    const map = new Map<string, PinPos>();
    canvasRef.current.querySelectorAll<HTMLElement>("[data-pin]").forEach((el) => {
      const key = el.dataset.pin!;
      const r = el.getBoundingClientRect();
      map.set(key, {
        x: r.left - cr.left + r.width / 2,
        y: r.top - cr.top + r.height / 2,
      });
    });
    pinMapRef.current = map;
    forceRender((n) => n + 1);
  }, []);

  useEffect(() => {
    if (loading) return;
    const t = setTimeout(measurePins, 150);
    const ro = new ResizeObserver(measurePins);
    if (canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener("resize", measurePins);
    return () => {
      clearTimeout(t);
      ro.disconnect();
      window.removeEventListener("resize", measurePins);
    };
  }, [loading, measurePins, datasetInfos.length]);

  // ─── Chat ──────────────────────────────────────────────────────

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInput("");
    setSending(true);

    try {
      let convId = conversationId;
      if (!convId) {
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        const { data: conv, error } = await supabase
          .from("conversations")
          .insert({ owner_id: userId, workspace_id: currentClient?.id, title: null, model_used: "claude-sonnet-4-20250514" } as any)
          .select("id")
          .single() as unknown as { data: { id: string } | null; error: { message: string } | null };
        if (error || !conv) {
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: "Error: Could not create conversation." },
          ]);
          return;
        }
        convId = conv.id;
        setConversationId(convId);
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, message: text, datalake: true }),
      });

      if (!res.ok) {
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data.error ?? "Failed"}` },
        ]);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) return;

      const decoder = new TextDecoder();
      let assistantText = "";
      let buffer = "";
      let rafId: number | null = null;
      let renderDirty = false;
      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

      const flushAssistant = () => {
        rafId = null;
        if (!renderDirty) return;
        renderDirty = false;
        const snap = assistantText;
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", content: snap };
          return next;
        });
      };

      const scheduleRender = () => {
        renderDirty = true;
        if (rafId === null) rafId = requestAnimationFrame(flushAssistant);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6);
          if (payload === "[DONE]") break;
          try {
            const evt = JSON.parse(payload);
            if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
              assistantText += evt.delta.text;
              scheduleRender();
            } else if (evt.type === "tool_result") {
              if (evt.result?.error) {
                assistantText += `\n\nSQL Error: ${evt.result.error}`;
              } else if (evt.result?.rows?.length > 0) {
                const preview = JSON.stringify(evt.result.rows.slice(0, 5), null, 2);
                assistantText += `\n\n\`\`\`\n${preview.slice(0, 600)}\n\`\`\``;
                if (evt.result.rowCount > 5) {
                  assistantText += `\n(${evt.result.rowCount} total rows)`;
                }
              }
              scheduleRender();
            } else if (evt.type === "error") {
              assistantText += `\n\nError: ${evt.error}`;
              scheduleRender();
            }
          } catch { /* skip malformed SSE */ }
        }
      }

      if (rafId !== null) { cancelAnimationFrame(rafId); flushAssistant(); }
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "Failed to send message." }]);
    } finally {
      setSending(false);
    }
  }, [input, sending, conversationId, userId]);

  // ─── Preview ────────────────────────────────────────────────────

  async function loadPreview() {
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/datalake/preview");
      const data = await res.json();
      if (!res.ok) {
        setPreviewRows([]);
        setPreviewCols([]);
        return;
      }
      setPreviewRows(data.rows ?? []);
      setPreviewCols(data.columns ?? []);
      setPreviewTotal(data.totalRows ?? 0);
    } catch {
      setPreviewRows([]);
      setPreviewCols([]);
    } finally {
      setPreviewLoading(false);
    }
  }

  // ─── Helpers ───────────────────────────────────────────────────

  function pinKey(datasetId: string, col: string) {
    return `ds::${datasetId}::${col}`;
  }

  function bezier(x1: number, y1: number, x2: number, y2: number): string {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const cpOffset = Math.max(Math.min(dx, dy) * 0.5, 60);
    return `M ${x1} ${y1} C ${x1 + cpOffset} ${y1}, ${x2 - cpOffset} ${y2}, ${x2} ${y2}`;
  }

  function pickBestPins(dsA: string, colA: string, dsB: string, colB: string) {
    const leftA = pinMapRef.current.get(pinKey(dsA, colA));
    const rightA = pinMapRef.current.get(`${pinKey(dsA, colA)}-r`);
    const leftB = pinMapRef.current.get(pinKey(dsB, colB));
    const rightB = pinMapRef.current.get(`${pinKey(dsB, colB)}-r`);

    const candidates = [
      { from: leftA, to: leftB },
      { from: leftA, to: rightB },
      { from: rightA, to: leftB },
      { from: rightA, to: rightB },
    ];

    let best: { from: PinPos; to: PinPos } | null = null;
    let bestDist = Infinity;

    for (const c of candidates) {
      if (!c.from || !c.to) continue;
      const dx = c.from.x - c.to.x;
      const dy = c.from.y - c.to.y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = c as { from: PinPos; to: PinPos };
      }
    }

    return best;
  }

  const wireColors = useMemo(() => {
    const map = new Map<string, string>();
    datasetLinks.forEach((link, i) => {
      map.set(link.id, WIRE_COLORS[i % WIRE_COLORS.length]);
    });
    return map;
  }, [datasetLinks]);

  const previewGridColumns = useMemo<DataGridColumn[]>(() => {
    return previewCols.map((col) => {
      const lc = col.toLowerCase();
      const looksNumeric =
        lc.includes("cost") || lc.includes("spend") || lc.includes("impression") ||
        lc.includes("click") || lc.includes("revenue") || lc.includes("count") ||
        lc.includes("total") || lc.includes("amount") || lc.includes("budget") ||
        lc.includes("cpm") || lc.includes("cpc") || lc.includes("ctr") || lc.includes("roas");
      const looksDate =
        lc.includes("date") || lc.includes("time") || lc === "day" || lc === "month" ||
        lc === "created_at" || lc === "updated_at";

      let colType = "text";
      if (looksNumeric) colType = "numeric";
      else if (looksDate) colType = "date";

      const sampleVal = previewRows.length > 0 ? previewRows[0][col] : null;
      if (colType === "text" && sampleVal != null) {
        const str = String(sampleVal);
        if (!isNaN(Number(str)) && str.trim() !== "") colType = "numeric";
        else if (!isNaN(Date.parse(str)) && /\d{4}/.test(str)) colType = "date";
      }

      return {
        id: col,
        header: col,
        accessorKey: col,
        type: colType,
        size: 160,
        meta: { colType },
      };
    });
  }, [previewCols, previewRows]);

  function getWireColorForCol(datasetId: string, colName: string): string | null {
    const link = datasetLinks.find(
      (l) =>
        (l.datasetAId === datasetId && l.colA === colName) ||
        (l.datasetBId === datasetId && l.colB === colName)
    );
    return link ? (wireColors.get(link.id) ?? null) : null;
  }

  const excludedSet = new Set(excludedColumns.map((e) => `${e.datasetId}::${e.column}`));
  function isColExcluded(datasetId: string, colName: string): boolean {
    return excludedSet.has(`${datasetId}::${colName}`);
  }

  // ─── Render ────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const hasJoins = datasetLinks.length > 0;
  const gridCols = Math.min(datasetInfos.length, 3);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Data Lake</h1>
          <p className="text-sm text-muted-foreground">
            Your unified view across all datasets and joins
          </p>
        </div>
        {hasJoins && (
          <Button onClick={() => setChatOpen(!chatOpen)}>
            <MessageSquare className="mr-1.5 h-4 w-4" />
            {chatOpen ? "Close Chat" : "Chat with Data Lake"}
          </Button>
        )}
      </div>

      {/* Stats row */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { icon: Database, label: "Datasets", value: stats.totalDatasets, bg: "bg-blue-100 dark:bg-blue-950", fg: "text-blue-600 dark:text-blue-400" },
            { icon: FileSpreadsheet, label: "Data Sources", value: stats.totalSources, bg: "bg-green-100 dark:bg-green-950", fg: "text-green-600 dark:text-green-400" },
            { icon: Link2, label: "Active Joins", value: stats.totalLinks, bg: "bg-purple-100 dark:bg-purple-950", fg: "text-purple-600 dark:text-purple-400" },
            { icon: Rows3, label: "Total Rows", value: stats.totalRows.toLocaleString(), bg: "bg-amber-100 dark:bg-amber-950", fg: "text-amber-600 dark:text-amber-400" },
          ].map((s) => (
            <Card key={s.label}>
              <CardContent className="flex items-center gap-3 py-4">
                <div className={`rounded-lg p-2 ${s.bg}`}>
                  <s.icon className={`h-5 w-5 ${s.fg}`} />
                </div>
                <div>
                  <p className="text-2xl font-bold">{s.value}</p>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ════════════════ NODE GRAPH (DATASET LEVEL) ════════════════ */}
      {datasetInfos.length > 0 && (
        <div
          ref={canvasRef}
          className="relative rounded-xl border bg-[repeating-radial-gradient(circle,hsl(var(--border)/0.1)_1px,transparent_1px)] bg-[length:20px_20px]"
          style={{ minHeight: 300 }}
        >
          {/* SVG wires */}
          <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible">
            {datasetLinks.map((link) => {
              const bestPair = pickBestPins(link.datasetAId, link.colA, link.datasetBId, link.colB);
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
          {datasetLinks.map((link) => {
            const bestPair = pickBestPins(link.datasetAId, link.colA, link.datasetBId, link.colB);
            if (!bestPair) return null;
            const { from: fromPos, to: toPos } = bestPair;
            const mx = (fromPos.x + toPos.x) / 2;
            const my = (fromPos.y + toPos.y) / 2;
            const color = wireColors.get(link.id) ?? "#888";
            return (
              <div
                key={`label-${link.id}`}
                className="absolute z-20 flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[10px] font-medium shadow-sm transition-transform hover:scale-110 cursor-default"
                style={{
                  left: mx,
                  top: my,
                  transform: "translate(-50%, -50%)",
                  borderColor: color,
                  color,
                }}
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
            {datasetInfos.map((ds) => (
              <div key={ds.id} className="rounded-xl border bg-card shadow-md overflow-hidden">
                {/* Dataset header */}
                <div className="flex items-center gap-2 border-b bg-muted/60 px-4 py-3">
                  <Database className="h-4 w-4 text-primary" />
                  <span className="flex-1 truncate text-sm font-bold">{ds.name}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {ds.fileCount} file{ds.fileCount !== 1 ? "s" : ""}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {ds.totalRows.toLocaleString()} rows
                  </span>
                  <Link href={`/datasets/${ds.id}`}>
                    <Button variant="ghost" size="icon" className="h-6 w-6">
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  </Link>
                  <Link href={`/datasets/${ds.id}/link`}>
                    <Button variant="ghost" size="icon" className="h-6 w-6">
                      <Pencil className="h-3 w-3" />
                    </Button>
                  </Link>
                </div>

                {/* Files list (compact) */}
                <div className="border-b bg-muted/20 px-4 py-1.5">
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {ds.files.map((f) => (
                      <span key={f.id} className="flex items-center gap-1 text-[10px] text-muted-foreground">
                        <File className="h-2.5 w-2.5" />
                        {f.fileName}
                        <span className="text-[9px] opacity-60">({f.rowCount})</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Unified schema columns */}
                <div>
                  {ds.schema.map((col) => {
                    if (col.name === "id" || col.name === "owner_id") return null;
                    const key = pinKey(ds.id, col.name);
                    const wireColor = getWireColorForCol(ds.id, col.name);
                    const excluded = isColExcluded(ds.id, col.name);
                    const isHoveredCol = datasetLinks.some(
                      (l) =>
                        l.id === hoveredWire &&
                        ((l.datasetAId === ds.id && l.colA === col.name) ||
                          (l.datasetBId === ds.id && l.colB === col.name))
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
                        <div
                          data-pin={key}
                          className="absolute z-30"
                          style={{
                            left: -5,
                            top: "50%",
                            transform: "translateY(-50%)",
                            width: 10,
                            height: 10,
                          }}
                        >
                          <svg width={10} height={10}>
                            <circle
                              cx={5} cy={5} r={4}
                              fill={wireColor ?? "hsl(var(--background))"}
                              stroke={wireColor ?? "hsl(var(--border))"}
                              strokeWidth={1.5}
                            />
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
                        <div
                          data-pin={`${key}-r`}
                          className="absolute z-30"
                          style={{
                            right: -5,
                            top: "50%",
                            transform: "translateY(-50%)",
                            width: 10,
                            height: 10,
                          }}
                        >
                          <svg width={10} height={10}>
                            <circle
                              cx={5} cy={5} r={4}
                              fill={wireColor ?? "hsl(var(--background))"}
                              stroke={wireColor ?? "hsl(var(--border))"}
                              strokeWidth={1.5}
                            />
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
      )}

      {/* Empty state */}
      {datasetInfos.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12">
            <Database className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No datasets yet. Upload data to start building your data lake.
            </p>
            <Link href="/datasets">
              <Button size="sm">Go to Datasets</Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {!hasJoins && datasetInfos.length > 1 && (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <Link2 className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            Join two or more datasets to unlock cross-dataset queries and the Data Lake chat.
          </p>
          <Link href={`/datasets/${datasetInfos[0].id}/link`}>
            <Button size="sm" className="mt-3">
              <Link2 className="mr-1.5 h-4 w-4" />
              Create Your First Join
            </Button>
          </Link>
        </div>
      )}

      {/* ════════════════ DATA PREVIEW ════════════════ */}
      {hasJoins && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Rows3 className="h-5 w-5" />
              Joined Data Preview
              {previewTotal > 0 && (
                <span className="text-xs font-normal text-muted-foreground">
                  ({previewTotal.toLocaleString()} total rows, showing first 50)
                </span>
              )}
            </h2>
            <Button variant="outline" size="sm" onClick={loadPreview} disabled={previewLoading}>
              {previewLoading ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : null}
              Refresh
            </Button>
          </div>

          {previewLoading && previewRows.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : previewRows.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No matching rows — check your join keys across datasets.
              </CardContent>
            </Card>
          ) : (
            <DataGrid
              columns={previewGridColumns}
              data={previewRows}
              showRowNumbers
              enableSorting
              enableFiltering
              enableColumnResizing
              maxHeight="60vh"
              emptyMessage="No matching rows — check your join keys across datasets."
            />
          )}
        </div>
      )}

      {/* ════════════════ CHAT PANEL ════════════════ */}
      {chatOpen && (
        <div className="fixed bottom-0 right-0 z-50 flex h-[520px] w-full max-w-lg flex-col rounded-t-xl border bg-background shadow-2xl sm:bottom-4 sm:right-4 sm:rounded-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">Data Lake Chat</span>
              <Badge variant="secondary" className="text-[10px]">
                {stats?.totalSources ?? 0} sources
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setChatOpen(false)}>
              &times;
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <Bot className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Ask anything across all your datasets and joins.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                  {[
                    "Summarize all my data",
                    "What tables do I have?",
                    "Top campaigns by cost?",
                  ].map((s) => (
                    <button
                      key={s}
                      className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
                      onClick={() => setInput(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                {msg.role === "assistant" && <Bot className="mt-0.5 h-5 w-5 shrink-0 text-primary" />}
                <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                  msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
                }`}>
                  <p className="whitespace-pre-wrap">{msg.content || "..."}</p>
                </div>
                {msg.role === "user" && <UserIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="border-t px-3 py-2">
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); sendMessage(); }}>
              <input
                type="text"
                className="flex-1 rounded-md border bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                placeholder="Ask about your data lake..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
              />
              <Button type="submit" size="icon" disabled={sending || !input.trim()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
