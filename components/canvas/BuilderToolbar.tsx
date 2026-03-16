"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import {
  Eye,
  Pencil,
  Save,
  Share2,
  Undo2,
  Redo2,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface BuilderToolbarProps {
  dashboard: { id: string; title: string };
  mode: "builder" | "viewer";
  onModeChange: (mode: "builder" | "viewer") => void;
  onSave: () => Promise<void>;
  isDirty: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export default function BuilderToolbar({
  dashboard,
  mode,
  onModeChange,
  onSave,
  isDirty,
  onUndo,
  onRedo,
}: BuilderToolbarProps) {
  const [title, setTitle] = useState(dashboard.title ?? "Untitled Dashboard");
  const [saving, setSaving] = useState(false);

  async function handleTitleBlur() {
    if (title === dashboard.title) return;
    const supabase = createClient();
    await (supabase.from("dashboards") as any)
      .update({ title })
      .eq("id", dashboard.id);
  }

  async function handleSave() {
    setSaving(true);
    await onSave();
    setSaving(false);
  }

  return (
    <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={handleTitleBlur}
        className="h-8 w-56 border-none bg-transparent text-base font-semibold shadow-none focus-visible:ring-1"
      />

      <div className="flex items-center rounded-lg bg-muted p-0.5">
        <button
          type="button"
          onClick={() => onModeChange("builder")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors",
            mode === "builder"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Pencil className="h-3.5 w-3.5" />
          Builder
        </button>
        <button
          type="button"
          onClick={() => onModeChange("viewer")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors",
            mode === "viewer"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Eye className="h-3.5 w-3.5" />
          Viewer
        </button>
      </div>

      <div className="flex-1" />

      <Button variant="ghost" size="icon" onClick={onUndo} title="Undo">
        <Undo2 className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" onClick={onRedo} title="Redo">
        <Redo2 className="h-4 w-4" />
      </Button>

      <Button variant="outline" size="sm" disabled>
        <Share2 className="h-4 w-4" />
        Share
      </Button>

      <Button
        size="sm"
        onClick={handleSave}
        disabled={!isDirty || saving}
      >
        {saving ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Save className="h-4 w-4" />
        )}
        Save
      </Button>
    </div>
  );
}
