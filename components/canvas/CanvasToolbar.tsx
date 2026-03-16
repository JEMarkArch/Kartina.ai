"use client";

import { useState, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Type,
  Heading,
  Filter,
  ImageIcon,
  Save,
  Loader2,
  Eye,
  Pencil,
  Undo2,
  Redo2,
  Plus,
  Globe,
  BookCheck,
} from "lucide-react";
import { useCanvasStore, type Widget } from "./useCanvasStore";
import { useClient } from "@/components/providers/ClientProvider";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface CanvasToolbarProps {
  dashboardId: string;
  dashboardOwnerId: string;
  initialWidgetIds: string[];
  mode: "builder" | "viewer";
  onModeChange: (mode: "builder" | "viewer") => void;
  onAddWidget?: () => void;
  isPublished?: boolean;
  onPublishChange?: (published: boolean) => void;
}

export default function CanvasToolbar({
  dashboardId,
  dashboardOwnerId,
  initialWidgetIds,
  mode,
  onModeChange,
  onAddWidget,
  isPublished = false,
  onPublishChange,
}: CanvasToolbarProps) {
  const {
    widgets,
    layout,
    isDirty,
    addWidget,
    pushToUndoStack,
    markClean,
    undo,
    redo,
  } = useCanvasStore();
  const [saving, setSaving] = useState(false);
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [imageCaption, setImageCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { can } = useClient();

  function addSimpleWidget(
    type: "text" | "title",
    defaults: Partial<Widget>
  ) {
    pushToUndoStack();
    const widget: Widget = {
      id: crypto.randomUUID(),
      dashboard_id: dashboardId,
      owner_id: dashboardOwnerId,
      widget_type: type,
      chart_config: {},
      text_content: defaults.text_content ?? (type === "title" ? "Title" : "Enter text here..."),
      source_query: null,
      position: { x: 0, y: Infinity, w: type === "title" ? 12 : 6, h: type === "title" ? 2 : 3 },
      filter_scope: null,
      style_overrides: defaults.style_overrides,
    };
    addWidget(widget);
  }

  function addFilterWidget() {
    pushToUndoStack();
    const widget: Widget = {
      id: crypto.randomUUID(),
      dashboard_id: dashboardId,
      owner_id: dashboardOwnerId,
      widget_type: "filter",
      chart_config: { type: "dropdown", column: "", scope: "all" },
      text_content: null,
      source_query: null,
      position: { x: 0, y: Infinity, w: 3, h: 2 },
      filter_scope: "global",
    };
    addWidget(widget);
  }

  function addImageWidget(url: string, caption: string) {
    pushToUndoStack();
    const widget: Widget = {
      id: crypto.randomUUID(),
      dashboard_id: dashboardId,
      owner_id: dashboardOwnerId,
      widget_type: "image",
      chart_config: { url },
      text_content: caption || null,
      source_query: null,
      position: { x: 0, y: Infinity, w: 4, h: 4 },
      filter_scope: null,
    };
    addWidget(widget);
    setImageDialogOpen(false);
    setImageUrl("");
    setImageCaption("");
  }

  async function handleImageUpload(file: File) {
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `dashboard-images/${dashboardOwnerId}/${dashboardId}/${crypto.randomUUID()}-${file.name}`;
      const { error } = await supabase.storage
        .from("datasets")
        .upload(path, file, { upsert: true });
      if (error) {
        toast.error("Upload failed");
        return;
      }
      const {
        data: { publicUrl },
      } = supabase.storage.from("datasets").getPublicUrl(path);
      addImageWidget(publicUrl, "");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const supabase = createClient();
      const layoutMap = Object.fromEntries(layout.map((l) => [l.i, l]));

      const { error: dashErr } = await (supabase.from("dashboards") as any)
        .update({ layout: layout as unknown as Json })
        .eq("id", dashboardId);

      if (dashErr) {
        toast.error("Failed to save layout: " + dashErr.message);
        return;
      }

      const widgetResults = await Promise.all(
        widgets.map((widget) => {
          const pos = layoutMap[widget.id];
          return supabase.from("widgets").upsert({
            id: widget.id,
            dashboard_id: dashboardId,
            owner_id: dashboardOwnerId,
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
      const deletions = initialWidgetIds.filter((id) => !currentIds.has(id));
      if (deletions.length > 0) {
        await Promise.all(
          deletions.map((id) => supabase.from("widgets").delete().eq("id", id))
        );
      }

      if (widgetErrors > 0) {
        toast.error(`Saved with ${widgetErrors} widget error(s) — check console`);
      } else {
        markClean();
        toast.success("Dashboard saved");
      }
    } finally {
      setSaving(false);
    }
  }

  const isBuilder = mode === "builder";

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 border-b bg-background/95 px-3 py-1.5 backdrop-blur">
        {isBuilder && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => addSimpleWidget("title", {})}
              className="gap-1 text-xs"
              title="Add title"
            >
              <Heading className="h-3.5 w-3.5" />
              Title
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => addSimpleWidget("text", {})}
              className="gap-1 text-xs"
              title="Add text"
            >
              <Type className="h-3.5 w-3.5" />
              Text
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={addFilterWidget}
              className="gap-1 text-xs"
              title="Add filter"
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setImageDialogOpen(true)}
              className="gap-1 text-xs"
              title="Add image"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Image
            </Button>
            {onAddWidget && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onAddWidget}
                className="gap-1 text-xs"
                title="Add chart"
              >
                <Plus className="h-3.5 w-3.5" />
                Chart
              </Button>
            )}
            <div className="mx-1 h-5 w-px bg-border" />
          </>
        )}

        <div className="flex items-center rounded-md bg-muted p-0.5">
          <button
            type="button"
            onClick={() => onModeChange("builder")}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors",
              isBuilder
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Pencil className="h-3 w-3" />
            Build
          </button>
          <button
            type="button"
            onClick={() => onModeChange("viewer")}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors",
              !isBuilder
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Eye className="h-3 w-3" />
            View
          </button>
        </div>

        <div className="flex-1" />

        {isBuilder && (
          <>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={undo} title="Undo">
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={redo} title="Redo">
              <Redo2 className="h-3.5 w-3.5" />
            </Button>

            {can("dashboards.publish") && onPublishChange && (
              <Button
                variant={isPublished ? "outline" : "default"}
                size="sm"
                className="gap-1 text-xs"
                disabled={publishing}
                onClick={async () => {
                  setPublishing(true);
                  try {
                    const supabase = createClient();
                    const newVal = !isPublished;
                    const { error } = await supabase
                      .from("dashboards")
                      .update({ is_published: newVal } as any)
                      .eq("id", dashboardId);
                    if (error) {
                      toast.error("Failed to update publish state");
                    } else {
                      onPublishChange(newVal);
                      toast.success(newVal ? "Dashboard published" : "Dashboard unpublished");
                    }
                  } finally {
                    setPublishing(false);
                  }
                }}
              >
                {publishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookCheck className="h-3.5 w-3.5" />
                )}
                {isPublished ? "Unpublish" : "Publish"}
              </Button>
            )}

            <Button size="sm" onClick={handleSave} disabled={!isDirty || saving} className="gap-1 text-xs">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save
            </Button>
          </>
        )}
      </div>

      <Dialog open={imageDialogOpen} onOpenChange={setImageDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Image</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Image URL</label>
              <Input
                placeholder="https://..."
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
              {imageUrl && (
                <Button
                  size="sm"
                  onClick={() => addImageWidget(imageUrl, imageCaption)}
                >
                  Add from URL
                </Button>
              )}
            </div>
            <div className="relative flex items-center">
              <div className="flex-1 border-t" />
              <span className="px-3 text-xs text-muted-foreground">or</span>
              <div className="flex-1 border-t" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Upload</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageUpload(file);
                }}
              />
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-full"
              >
                {uploading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ImageIcon className="mr-2 h-4 w-4" />
                )}
                Choose File
              </Button>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Caption (optional)</label>
              <Input
                placeholder="Image caption..."
                value={imageCaption}
                onChange={(e) => setImageCaption(e.target.value)}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
