"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  LayoutDashboard,
  Plus,
  Loader2,
  X,
  ChevronLeft,
} from "lucide-react";

import dynamic from "next/dynamic";
import { useCanvasStore, type Widget } from "@/components/canvas/useCanvasStore";

const DashboardCanvas = dynamic(
  () => import("@/components/canvas/DashboardCanvas"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
      </div>
    ),
  }
);

export interface DragChartPayload {
  chartConfig: Record<string, unknown>;
  sourceQuery: string;
  insightSummary: string;
}

interface DashboardOption {
  id: string;
  title: string;
  scope: string;
  widgetCount: number;
}

interface DashboardData {
  id: string;
  title: string;
  owner_id: string;
  dataset_id: string | null;
  scope?: string;
  source_id?: string | null;
  widgets?: Record<string, unknown>[];
  [key: string]: unknown;
}

interface ChatCanvasLayoutProps {
  children: React.ReactNode;
  canvasOpen: boolean;
  onCanvasClose?: () => void;
  userId: string;
  datasetId: string;
  pendingChart?: DragChartPayload | null;
  onChartAdded?: () => void;
  dashboard?: DashboardData | null;
  isOwner?: boolean;
  chatWidthPercent?: number;
}

export default function ChatCanvasLayout({
  children,
  canvasOpen,
  onCanvasClose,
  userId,
  datasetId,
  pendingChart,
  onChartAdded,
  dashboard: preloadedDashboard,
  isOwner = true,
  chatWidthPercent = 50,
}: ChatCanvasLayoutProps) {
  const [dashboards, setDashboards] = useState<DashboardOption[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedDashboardId, setSelectedDashboardId] = useState<string | null>(
    preloadedDashboard?.id ?? null
  );
  const [loadedDashboard, setLoadedDashboard] = useState<DashboardData | null>(
    preloadedDashboard ?? null
  );
  const [loadingDash, setLoadingDash] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);
  const pendingChartRef = useRef(pendingChart);
  pendingChartRef.current = pendingChart;

  useEffect(() => {
    if (preloadedDashboard) {
      setLoadedDashboard(preloadedDashboard);
      setSelectedDashboardId(preloadedDashboard.id);
    }
  }, [preloadedDashboard]);

  useEffect(() => {
    if (!canvasOpen || preloadedDashboard || selectedDashboardId) return;
    setLoadingList(true);
    const supabase = createClient();
    supabase
      .from("dashboards")
      .select("id, title, scope, widgets(count)")
      .eq("owner_id", userId)
      .order("updated_at", { ascending: false })
      .then(
        ({ data }) => {
          setDashboards(
            (data ?? []).map((d) => ({
              id: d.id,
              title: d.title ?? "Untitled",
              scope: d.scope ?? "dataset",
              widgetCount:
                (d.widgets as { count: number }[])?.[0]?.count ?? 0,
            }))
          );
          setLoadingList(false);
        },
        () => setLoadingList(false)
      );
  }, [canvasOpen, userId, preloadedDashboard, selectedDashboardId]);

  const addPendingChartToStore = useCallback(
    (dashId: string) => {
      const chart = pendingChartRef.current;
      if (!chart) return;
      const newWidget: Widget = {
        id: crypto.randomUUID(),
        dashboard_id: dashId,
        owner_id: userId,
        widget_type: "chart",
        chart_config: chart.chartConfig,
        source_query: chart.sourceQuery,
        text_content: chart.insightSummary || null,
        position: { x: 0, y: Infinity, w: 12, h: 5 },
        filter_scope: "global",
      };
      // Small delay to ensure DashboardCanvas has mounted and hydrated the store
      setTimeout(() => {
        useCanvasStore.getState().pushToUndoStack();
        useCanvasStore.getState().addWidget(newWidget);
      }, 100);
      onChartAdded?.();
    },
    [userId, onChartAdded]
  );

  const loadDashboard = useCallback(
    async (id: string) => {
      setLoadingDash(true);
      const supabase = createClient();
      const { data } = await supabase
        .from("dashboards")
        .select(
          "*, widgets(*), datasets(*), data_sources:source_id(id, file_name, table_name, schema_meta)"
        )
        .eq("id", id)
        .single();
      if (data) {
        setLoadedDashboard(data as DashboardData);
        setSelectedDashboardId(id);
        if (pendingChartRef.current) {
          addPendingChartToStore(id);
        }
      }
      setLoadingDash(false);
    },
    [addPendingChartToStore]
  );

  async function createNewDashboard() {
    const title = newTitle.trim() || "Chat Dashboard";
    setCreating(true);
    const supabase = createClient();
    const { data: dash } = await supabase
      .from("dashboards")
      .insert({
        owner_id: userId,
        title,
        dataset_id: datasetId === "__datalake__" ? null : datasetId,
        layout: [],
        filters: [],
        is_public: false,
        scope: datasetId === "__datalake__" ? "datalake" : "dataset",
      })
      .select("id")
      .single();
    setCreating(false);
    if (dash) {
      setShowNewForm(false);
      setNewTitle("");
      await loadDashboard(dash.id);
    }
  }

  function handleBack() {
    setSelectedDashboardId(null);
    setLoadedDashboard(null);
  }

  const [dragOver, setDragOver] = useState(false);

  const addWidgetToStore = useCanvasStore((s) => s.addWidget);
  const pushToUndoStack = useCanvasStore((s) => s.pushToUndoStack);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const raw = e.dataTransfer.getData("application/dashboard-chart");
      if (!raw || !loadedDashboard) return;
      try {
        const payload = JSON.parse(raw) as DragChartPayload;
        pushToUndoStack();
        const newWidget: Widget = {
          id: crypto.randomUUID(),
          dashboard_id: loadedDashboard.id,
          owner_id: userId,
          widget_type: "chart",
          chart_config: payload.chartConfig,
          source_query: payload.sourceQuery,
          text_content: payload.insightSummary || null,
          position: { x: 0, y: Infinity, w: 12, h: 5 },
          filter_scope: "global",
        };
        addWidgetToStore(newWidget);
      } catch {
        /* invalid payload */
      }
    },
    [loadedDashboard, userId, addWidgetToStore, pushToUndoStack]
  );

  const handleCanvasDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("application/dashboard-chart")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setDragOver(true);
    }
  }, []);

  const handleCanvasDragLeave = useCallback(() => setDragOver(false), []);

  const canvasWidth = canvasOpen ? 100 - chatWidthPercent : 0;

  return (
    <div className="flex h-full overflow-hidden">
      <div
        className="flex h-full min-w-0 flex-col overflow-hidden transition-all duration-300 ease-in-out"
        style={{ width: canvasOpen ? `${chatWidthPercent}%` : "100%" }}
      >
        {children}
      </div>

      <div
        className={cn(
          "flex h-full flex-col overflow-hidden transition-all duration-300 ease-in-out",
          canvasOpen ? "border-l border-border" : "w-0"
        )}
        style={{ width: canvasOpen ? `${canvasWidth}%` : "0%" }}
      >
        {canvasOpen && (
          <>
            {loadedDashboard ? (
              <div className="flex h-full flex-col">
                {!preloadedDashboard && (
                  <div className="flex items-center gap-2 border-b bg-background px-3 py-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={handleBack}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {loadedDashboard.title}
                    </span>
                    {onCanvasClose && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={onCanvasClose}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}
                <div
                  className={cn(
                    "flex-1 overflow-auto transition-colors",
                    dragOver && "bg-primary/5 ring-2 ring-inset ring-primary/30"
                  )}
                  onDrop={handleCanvasDrop}
                  onDragOver={handleCanvasDragOver}
                  onDragLeave={handleCanvasDragLeave}
                >
                  <DashboardCanvas
                    key={loadedDashboard.id}
                    dashboard={loadedDashboard as any}
                    dataset={(loadedDashboard as any).datasets ?? null}
                    source={(loadedDashboard as any).data_sources ?? null}
                    scope={
                      (loadedDashboard.scope as string) ?? "dataset"
                    }
                    isOwner={isOwner}
                    useNewToolbar
                  />
                </div>
              </div>
            ) : (
              <div className="relative flex h-full flex-col">
                <div className="flex items-center gap-2 border-b bg-background px-4 py-3">
                  <LayoutDashboard className="h-5 w-5 text-muted-foreground" />
                  <h3 className="text-sm font-semibold">
                    Add to Dashboard
                  </h3>
                  <div className="flex-1" />
                  {onCanvasClose && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={onCanvasClose}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-4">
                  {!showNewForm ? (
                    <button
                      onClick={() => setShowNewForm(true)}
                      className="flex w-full items-center gap-3 rounded-lg border-2 border-dashed border-border p-3 text-sm transition-colors hover:border-primary hover:bg-primary/5"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                        <Plus className="h-4 w-4 text-primary" />
                      </div>
                      <div className="text-left">
                        <p className="font-medium">New Dashboard</p>
                        <p className="text-xs text-muted-foreground">
                          Create a new dashboard
                        </p>
                      </div>
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-primary bg-primary/5 p-3">
                      <Input
                        placeholder="Dashboard title..."
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === "Enter" && createNewDashboard()
                        }
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setShowNewForm(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={createNewDashboard}
                          disabled={creating}
                        >
                          {creating && (
                            <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                          )}
                          Create
                        </Button>
                      </div>
                    </div>
                  )}

                  {loadingList ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : dashboards.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No dashboards yet.
                    </p>
                  ) : (
                    dashboards.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => loadDashboard(d.id)}
                        disabled={loadingDash}
                        className="flex w-full items-center gap-3 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-accent disabled:opacity-50"
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                          <LayoutDashboard className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="flex-1 overflow-hidden">
                          <p className="truncate font-medium">{d.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {d.widgetCount} widget
                            {d.widgetCount !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                {loadingDash && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/60">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
