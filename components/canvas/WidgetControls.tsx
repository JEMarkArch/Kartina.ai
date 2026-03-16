"use client";

import { memo, useState } from "react";
import { GripVertical, Pencil, Trash2, ImageIcon, Filter, Type, Heading } from "lucide-react";
import type { Widget } from "./useCanvasStore";

interface WidgetControlsProps {
  widget: Widget;
  onEdit: () => void;
  onDelete: () => void;
}

const EDIT_META: Record<string, { icon: typeof Pencil; title: string }> = {
  chart: { icon: Pencil, title: "Edit chart" },
  image: { icon: ImageIcon, title: "Edit image" },
  filter: { icon: Filter, title: "Edit filter" },
  title: { icon: Heading, title: "Edit title" },
  text: { icon: Type, title: "Edit text" },
};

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

  const meta = EDIT_META[widget.widget_type] ?? { icon: Pencil, title: "Edit widget" };
  const EditIcon = meta.icon;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
      <div className="absolute inset-0 rounded-lg ring-2 ring-primary/30" />

      <div className="drag-handle absolute left-1 top-1 cursor-grab rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </div>

      <div className="absolute right-1 top-1 flex items-center gap-1">
        <button
          type="button"
          onClick={onEdit}
          className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          title={meta.title}
        >
          <EditIcon className="h-3.5 w-3.5" />
        </button>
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
