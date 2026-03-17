"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { Responsive, WidthProvider } from "react-grid-layout";
import "react-grid-layout/css/styles.css";

import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { useCanvasStore, type Widget, type LayoutItem } from "./useCanvasStore";
import BuilderToolbar from "./BuilderToolbar";
import CanvasToolbar from "./CanvasToolbar";
import WidgetRenderer from "./WidgetRenderer";
import WidgetControls from "./WidgetControls";
import TitleEditDialog from "./TitleEditDialog";
import TextEditDialog from "./TextEditDialog";
import FilterEditDialog from "./FilterEditDialog";
import ImageEditDialog from "./ImageEditDialog";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const ChartEditor = dynamic(
  () => import("@/components/charts/ChartEditor"),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    ),
  }
);

const ReactGridLayout = WidthProvider(Responsive);

interface DashboardRecord {
  id: string;
  title: string;
  owner_id: string;
  dataset_id: string | null;
  scope?: string;
  source_id?: string | null;
  widgets?: Widget[];
}

interface WidgetConfig {
  widget_type?: "chart" | "table" | "text" | "filter" | "title" | "image";
  chart_config?: Record<string, unknown>;
  source_query?: string;
  text_content?: string;
  style_overrides?: Record<string, unknown>;
  size?: { w: number; h: number };
}

const GRID_COLS = { lg: 12, md: 12, sm: 12, xs: 12, xxs: 12 };
const GRID_BREAKPOINTS = { lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 };
const GRID_MARGIN: [number, number] = [16, 16];

interface DashboardCanvasProps {
  dashboard: DashboardRecord;
  dataset: Record<string, unknown> | null;
  source?: Record<string, unknown> | null;
  scope?: string;
  isOwner: boolean;
  standaloneViewer?: boolean;
  useNewToolbar?: boolean;
}

export default function DashboardCanvas({
  dashboard,
  dataset,
  source,
  scope = "dataset",
  isOwner,
  standaloneViewer = false,
  useNewToolbar = false,
}: DashboardCanvasProps) {
  void dataset;
  void source;
  void scope;
  const {
    widgets,
    layout,
    mode,
    isDirty,
    setWidgets,
    setLayout,
    setMode,
    addWidget,
    removeWidget,
    updateWidget,
    syncLayoutFromGrid,
    commitLayoutChange,
    pushToUndoStack,
    markClean,
    undo,
    redo,
  } = useCanvasStore();

  const [editingWidget, setEditingWidget] = useState<Widget | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [titleEditWidget, setTitleEditWidget] = useState<Widget | null>(null);
  const [textEditWidget, setTextEditWidget] = useState<Widget | null>(null);
  const [filterEditWidget, setFilterEditWidget] = useState<Widget | null>(null);
  const [imageEditWidget, setImageEditWidget] = useState<Widget | null>(null);
  const initialWidgetIdsRef = useRef<string[]>([]);
  const dashIdRef = useRef(dashboard.id);

  // Revision counter bumped by addWidget so we can re-derive gridLayouts
  const [layoutRev, setLayoutRev] = useState(0);

  const gridLayouts = useMemo(() => {
    void layoutRev; // depend on rev to pick up addWidget changes
    return { lg: layout, md: layout, sm: layout, xs: layout, xxs: layout };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutRev]);

  useEffect(() => {
    dashIdRef.current = dashboard.id;
    const initialWidgets: Widget[] = (dashboard.widgets ?? []).map((w) => ({
      id: w.id,
      dashboard_id: w.dashboard_id,
      owner_id: w.owner_id,
      widget_type: w.widget_type,
      chart_config: w.chart_config,
      text_content: w.text_content,
      source_query: w.source_query,
      position: w.position,
      filter_scope: w.filter_scope,
      style_overrides: w.style_overrides,
    }));

    const initialLayout: LayoutItem[] = initialWidgets.map((w) => ({
      i: w.id,
      x: w.position?.x ?? 0,
      y: w.position?.y ?? 0,
      w: w.position?.w ?? 6,
      h: w.position?.h ?? 4,
      minW: 2,
      minH: 2,
    }));

    initialWidgetIdsRef.current = initialWidgets.map((w) => w.id);
    setWidgets(initialWidgets);
    setLayout(initialLayout);
    setLayoutRev((r) => r + 1);
    if (!isOwner) setMode("viewer");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.id]);

  // Bump layoutRev when widgets array length changes (addWidget/removeWidget)
  const prevWidgetCount = useRef(widgets.length);
  useEffect(() => {
    if (widgets.length !== prevWidgetCount.current) {
      prevWidgetCount.current = widgets.length;
      setLayoutRev((r) => r + 1);
    }
  }, [widgets.length]);

  // Sync layout from grid — does NOT mark dirty.
  // Only called during drag/resize interactions, NOT on every onLayoutChange.
  const syncGridToStore = useCallback(
    (gridLayout: LayoutItem[]) => {
      if (!Array.isArray(gridLayout) || gridLayout.length === 0) return;
      syncLayoutFromGrid(
        gridLayout.map((item) => ({
          i: item.i,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          minW: item.minW ?? 2,
          minH: item.minH ?? 2,
        }))
      );
    },
    [syncLayoutFromGrid]
  );

  // Sync grid's compacted layout back to the store so save picks up
  // correct positions. Since gridLayouts depends on layoutRev (not layout),
  // this won't cause the grid to re-render from the prop.
  const handleLayoutChange = useCallback(
    (_current: LayoutItem[], allLayouts: Record<string, LayoutItem[]>) => {
      const lg = allLayouts?.lg ?? _current;
      if (!Array.isArray(lg) || lg.length === 0) return;
      syncGridToStore(lg);
    },
    [syncGridToStore]
  );

  // User finished dragging — sync final layout + commit as dirty + push undo
  const handleDragStop = useCallback(
    (currentLayout: LayoutItem[], _oldItem: LayoutItem, _newItem: LayoutItem) => {
      pushToUndoStack();
      syncGridToStore(currentLayout);
      commitLayoutChange();
    },
    [pushToUndoStack, syncGridToStore, commitLayoutChange]
  );

  // User finished resizing — sync final layout + commit as dirty + push undo
  const handleResizeStop = useCallback(
    (currentLayout: LayoutItem[], _oldItem: LayoutItem, _newItem: LayoutItem) => {
      pushToUndoStack();
      syncGridToStore(currentLayout);
      commitLayoutChange();
    },
    [pushToUndoStack, syncGridToStore, commitLayoutChange]
  );

  async function handleSave() {
    const supabase = createClient();
    const layoutMap = Object.fromEntries(layout.map((l) => [l.i, l]));

    const { error: dashErr } = await (supabase.from("dashboards") as any)
      .update({ layout: layout as unknown as Json })
      .eq("id", dashIdRef.current);

    if (dashErr) {
      toast.error("Failed to save dashboard: " + dashErr.message);
      return;
    }

    const widgetResults = await Promise.all(
      widgets.map((widget) => {
        const pos = layoutMap[widget.id];
        return supabase
          .from("widgets")
          .upsert({
            id: widget.id,
            dashboard_id: dashIdRef.current,
            owner_id: dashboard.owner_id,
            widget_type: widget.widget_type,
            chart_config: widget.chart_config as unknown as Json,
            text_content: widget.text_content,
            source_query: widget.source_query,
            position: (pos
              ? { x: pos.x, y: pos.y, w: pos.w, h: pos.h }
              : widget.position) as unknown as Json,
            filter_scope: widget.filter_scope,
            style_overrides: (widget.style_overrides ?? null) as unknown as Json,
          } as any);
      })
    );

    const widgetErrors = widgetResults.filter((r) => r.error).length;
    widgetResults.forEach((r, i) => {
      if (r.error) console.error("Widget save error:", widgets[i].id, r.error);
    });

    const currentIds = new Set(widgets.map((w) => w.id));
    const deletions = initialWidgetIdsRef.current.filter((id) => !currentIds.has(id));
    if (deletions.length > 0) {
      await Promise.all(
        deletions.map((id) => supabase.from("widgets").delete().eq("id", id))
      );
    }
    initialWidgetIdsRef.current = widgets.map((w) => w.id);

    if (widgetErrors > 0) {
      toast.error(`Saved with ${widgetErrors} widget error(s) — check console`);
    } else {
      markClean();
      toast.success("Dashboard saved");
    }
  }

  function handleAddWidget() {
    pushToUndoStack();
    setEditingWidget(null);
    setEditorOpen(true);
  }

  function handleEditWidget(widget: Widget) {
    switch (widget.widget_type) {
      case "title":
        setTitleEditWidget(widget);
        break;
      case "text":
        setTextEditWidget(widget);
        break;
      case "filter":
        setFilterEditWidget(widget);
        break;
      case "image":
        setImageEditWidget(widget);
        break;
      case "chart":
      default:
        setEditingWidget(widget);
        setEditorOpen(true);
        break;
    }
  }

  function handleUpdateWidgetContent(
    widgetId: string,
    updates: Partial<Pick<Widget, "text_content" | "chart_config" | "style_overrides">>
  ) {
    pushToUndoStack();
    updateWidget(widgetId, updates);
  }

  function handleDeleteWidget(widget: Widget) {
    pushToUndoStack();
    removeWidget(widget.id);
  }

  function handleEditorSave(config: WidgetConfig) {
    const { updateLayout } = useCanvasStore.getState();
    if (editingWidget) {
      pushToUndoStack();
      updateWidget(editingWidget.id, {
        widget_type: config.widget_type ?? "chart",
        chart_config: config.chart_config,
        source_query: config.source_query,
        text_content: config.text_content ?? null,
        style_overrides: config.style_overrides,
      });
      if (config.size) {
        const currentLayout = useCanvasStore.getState().layout;
        updateLayout(
          currentLayout.map((l) =>
            l.i === editingWidget.id ? { ...l, w: config.size!.w, h: config.size!.h } : l
          )
        );
      }
    } else {
      const w = config.size?.w ?? 6;
      const h = config.size?.h ?? 4;
      const newWidget: Widget = {
        id: crypto.randomUUID(),
        dashboard_id: dashIdRef.current,
        owner_id: dashboard.owner_id,
        widget_type: config.widget_type ?? "chart",
        chart_config: config.chart_config ?? {},
        text_content: config.text_content ?? null,
        source_query: config.source_query ?? null,
        position: { x: 0, y: Infinity, w, h },
        filter_scope: null,
        style_overrides: config.style_overrides,
      };
      addWidget(newWidget);
    }
    setEditorOpen(false);
    setEditingWidget(null);
  }

  const isStatic = mode === "viewer";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!standaloneViewer && (
        useNewToolbar ? (
          <CanvasToolbar
            dashboardId={dashIdRef.current}
            dashboardOwnerId={dashboard.owner_id}
            initialWidgetIds={initialWidgetIdsRef.current}
            mode={mode}
            onModeChange={setMode}
            onAddWidget={handleAddWidget}
          />
        ) : (
          <BuilderToolbar
            dashboard={dashboard}
            mode={mode}
            onModeChange={setMode}
            onSave={handleSave}
            isDirty={isDirty}
            onUndo={undo}
            onRedo={redo}
          />
        )
      )}

      <div className="flex-1 overflow-auto p-4">
        {widgets.length === 0 && mode === "builder" ? (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-4 rounded-lg border-2 border-dashed border-border">
            <p className="text-sm text-muted-foreground">
              Your dashboard is empty. Add your first widget to get started.
            </p>
            <Button onClick={handleAddWidget}>
              <Plus className="h-4 w-4" />
              Add Widget
            </Button>
          </div>
        ) : (
          <ReactGridLayout
            breakpoints={GRID_BREAKPOINTS}
            cols={GRID_COLS}
            rowHeight={80}
            layouts={gridLayouts}
            onLayoutChange={handleLayoutChange}
            onDragStop={handleDragStop}
            onResizeStop={handleResizeStop}
            isDraggable={!isStatic}
            isResizable={!isStatic}
            draggableHandle=".drag-handle"
            compactType="vertical"
            margin={GRID_MARGIN}
          >
            {widgets.map((widget) => (
              <div
                key={widget.id}
                className="group relative rounded-lg border border-border bg-card shadow-sm"
              >
                <div className="absolute inset-0 overflow-hidden rounded-lg">
                  <WidgetRenderer
                    widget={widget}
                    isBuilder={mode === "builder"}
                    onUpdateContent={(updates) =>
                      handleUpdateWidgetContent(widget.id, updates)
                    }
                  />
                </div>
                {mode === "builder" && (
                  <WidgetControls
                    widget={widget}
                    onEdit={() => handleEditWidget(widget)}
                    onDelete={() => handleDeleteWidget(widget)}
                  />
                )}
              </div>
            ))}
          </ReactGridLayout>
        )}
      </div>



      {editorOpen && (
        <ChartEditor
          widget={editingWidget ?? undefined}
          datasetId={dashboard.dataset_id}
          onSave={handleEditorSave}
          onClose={() => {
            setEditorOpen(false);
            setEditingWidget(null);
          }}
        />
      )}

      <TitleEditDialog
        widget={titleEditWidget}
        onClose={() => setTitleEditWidget(null)}
        onSave={(updates) => {
          if (!titleEditWidget) return;
          pushToUndoStack();
          updateWidget(titleEditWidget.id, updates);
          setTitleEditWidget(null);
        }}
      />

      <TextEditDialog
        widget={textEditWidget}
        onClose={() => setTextEditWidget(null)}
        onSave={(updates) => {
          if (!textEditWidget) return;
          pushToUndoStack();
          updateWidget(textEditWidget.id, updates);
          setTextEditWidget(null);
        }}
      />

      <FilterEditDialog
        widget={filterEditWidget}
        onClose={() => setFilterEditWidget(null)}
        onSave={(updates) => {
          if (!filterEditWidget) return;
          pushToUndoStack();
          updateWidget(filterEditWidget.id, updates);
          setFilterEditWidget(null);
        }}
      />

      <ImageEditDialog
        widget={imageEditWidget}
        dashboardId={dashIdRef.current}
        ownerId={dashboard.owner_id}
        onClose={() => setImageEditWidget(null)}
        onSave={(updates) => {
          if (!imageEditWidget) return;
          pushToUndoStack();
          updateWidget(imageEditWidget.id, updates);
          setImageEditWidget(null);
        }}
      />
    </div>
  );
}
