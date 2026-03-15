"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { Responsive, WidthProvider } from "react-grid-layout";
import "react-grid-layout/css/styles.css";

import { createClient } from "@/lib/supabase/client";
import { useCanvasStore, type Widget, type LayoutItem } from "./useCanvasStore";
import BuilderToolbar from "./BuilderToolbar";
import CanvasToolbar from "./CanvasToolbar";
import WidgetRenderer from "./WidgetRenderer";
import WidgetControls from "./WidgetControls";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  widget_type?: "chart" | "text" | "filter" | "title" | "image";
  chart_config?: Record<string, unknown>;
  source_query?: string;
  text_content?: string;
  style_overrides?: Record<string, unknown>;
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
  const [imageEditWidget, setImageEditWidget] = useState<Widget | null>(null);
  const initialWidgetIdsRef = useRef<string[]>([]);
  const dashIdRef = useRef(dashboard.id);

  const gridLayouts = useMemo(() => {
    return { lg: layout, md: layout, sm: layout, xs: layout, xxs: layout };
  }, [layout]);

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
    if (!isOwner) setMode("viewer");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.id]);

  // Sync layout from grid — does NOT mark dirty
  const handleLayoutChange = useCallback(
    (_current: LayoutItem[], allLayouts: Record<string, LayoutItem[]>) => {
      const lg = allLayouts?.lg ?? _current;
      if (!Array.isArray(lg) || lg.length === 0) return;
      syncLayoutFromGrid(
        lg.map((item) => ({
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

  // User finished dragging — commit as dirty + push undo
  const handleDragStop = useCallback(
    (_layout: LayoutItem[], _oldItem: LayoutItem, _newItem: LayoutItem) => {
      pushToUndoStack();
      commitLayoutChange();
    },
    [pushToUndoStack, commitLayoutChange]
  );

  // User finished resizing — commit as dirty + push undo
  const handleResizeStop = useCallback(
    (_layout: LayoutItem[], _oldItem: LayoutItem, _newItem: LayoutItem) => {
      pushToUndoStack();
      commitLayoutChange();
    },
    [pushToUndoStack, commitLayoutChange]
  );

  async function handleSave() {
    const supabase = createClient();
    const layoutMap = Object.fromEntries(layout.map((l) => [l.i, l]));

    const { error: dashErr } = await supabase
      .from("dashboards")
      .update({ layout: layout })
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
            chart_config: widget.chart_config,
            text_content: widget.text_content,
            source_query: widget.source_query,
            position: pos
              ? { x: pos.x, y: pos.y, w: pos.w, h: pos.h }
              : widget.position,
            filter_scope: widget.filter_scope,
          });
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
    if (widget.widget_type === "text" || widget.widget_type === "title") {
      return;
    }
    if (widget.widget_type === "image") {
      setImageEditWidget(widget);
      return;
    }
    if (widget.widget_type === "filter") {
      return;
    }
    setEditingWidget(widget);
    setEditorOpen(true);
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
    if (editingWidget) {
      pushToUndoStack();
      updateWidget(editingWidget.id, {
        widget_type: config.widget_type ?? "chart",
        chart_config: config.chart_config,
        source_query: config.source_query,
        text_content: config.text_content ?? null,
        style_overrides: config.style_overrides,
      });
    } else {
      const newWidget: Widget = {
        id: crypto.randomUUID(),
        dashboard_id: dashIdRef.current,
        owner_id: dashboard.owner_id,
        widget_type: config.widget_type ?? "chart",
        chart_config: config.chart_config ?? {},
        text_content: config.text_content ?? null,
        source_query: config.source_query ?? null,
        position: { x: 0, y: Infinity, w: 6, h: 4 },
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

      {!standaloneViewer && mode === "builder" && widgets.length > 0 && (
        <button
          onClick={handleAddWidget}
          className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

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

      <ImageEditDialog
        widget={imageEditWidget}
        onClose={() => setImageEditWidget(null)}
        onSave={(url, caption) => {
          if (!imageEditWidget) return;
          pushToUndoStack();
          updateWidget(imageEditWidget.id, {
            chart_config: { url },
            text_content: caption || null,
          });
          setImageEditWidget(null);
        }}
      />
    </div>
  );
}

function ImageEditDialog({
  widget,
  onClose,
  onSave,
}: {
  widget: Widget | null;
  onClose: () => void;
  onSave: (url: string, caption: string) => void;
}) {
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");

  useEffect(() => {
    if (widget) {
      setUrl((widget.chart_config?.url as string) ?? "");
      setCaption(widget.text_content ?? "");
    }
  }, [widget]);

  return (
    <Dialog open={!!widget} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Image</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <label className="text-sm font-medium">Image URL</label>
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>
          {url && (
            <img
              src={url}
              alt="Preview"
              className="h-32 w-full rounded border object-cover"
            />
          )}
          <div className="space-y-2">
            <label className="text-sm font-medium">Caption (optional)</label>
            <Input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Image caption..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => onSave(url, caption)}>Save</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
