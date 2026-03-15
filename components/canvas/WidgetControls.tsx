"use client";

import { memo, useState } from "react";
import { GripVertical, Pencil, Trash2, Settings2, ImageIcon } from "lucide-react";
import type { Widget } from "./useCanvasStore";

interface WidgetControlsProps {
  widget: Widget;
  onEdit: () => void;
  onDelete: () => void;
}

export default memo(function WidgetControls({
  widget,
  onEdit,
  onDelete,
}: WidgetControlsProps) {
  const [confirming, setConfirming] = useState(false);

  function handleDelete() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    onDelete();
    setConfirming(false);
  }

  const showEditButton = widget.widget_type === "chart" || widget.widget_type === "image";
  const showFilterConfig = widget.widget_type === "filter";

  const EditIcon = widget.widget_type === "image" ? ImageIcon : Pencil;
  const editTitle =
    widget.widget_type === "chart" ? "Edit chart" :
    widget.widget_type === "image" ? "Edit image" :
    "Edit widget";

  return (
    <div className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
      <div className="absolute inset-0 rounded-lg ring-2 ring-primary/30" />

      <div className="drag-handle absolute left-1 top-1 cursor-grab rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </div>

      <div className="absolute right-1 top-1 flex items-center gap-1">
        {showEditButton && (
          <button
            type="button"
            onClick={onEdit}
            className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            title={editTitle}
          >
            <EditIcon className="h-3.5 w-3.5" />
          </button>
        )}
        {showFilterConfig && (
          <span className="px-1 text-[10px] text-muted-foreground">
            Use <Settings2 className="inline h-3 w-3" /> to configure
          </span>
        )}
        <button
          type="button"
          onClick={handleDelete}
          onMouseLeave={() => setConfirming(false)}
          className={`rounded p-1.5 transition-colors ${
            confirming
              ? "bg-destructive text-destructive-foreground"
              : "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          }`}
          title={confirming ? "Click again to confirm" : "Delete widget"}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
