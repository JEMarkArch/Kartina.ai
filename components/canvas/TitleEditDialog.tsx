"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Widget } from "./useCanvasStore";

const FONT_FAMILIES = [
  { label: "Default (Inter)", value: "inherit" },
  { label: "Serif", value: "Georgia, serif" },
  { label: "Mono", value: "ui-monospace, monospace" },
  { label: "Sans Condensed", value: "'Arial Narrow', sans-serif" },
] as const;

const FONT_WEIGHTS = [
  { label: "Normal", value: "400" },
  { label: "Medium", value: "500" },
  { label: "Semibold", value: "600" },
  { label: "Bold", value: "700" },
] as const;

const COLOR_PRESETS = [
  "#000000", "#374151", "#6b7280", "#dc2626",
  "#ea580c", "#ca8a04", "#16a34a", "#2563eb",
  "#7c3aed", "#db2777", "#ffffff",
];

interface TitleEditDialogProps {
  widget: Widget | null;
  onClose: () => void;
  onSave: (updates: { text_content: string; style_overrides: Record<string, unknown> }) => void;
}

export default function TitleEditDialog({ widget, onClose, onSave }: TitleEditDialogProps) {
  const so = (widget?.style_overrides ?? {}) as Record<string, unknown>;

  const [text, setText] = useState("");
  const [fontFamily, setFontFamily] = useState("inherit");
  const [fontSize, setFontSize] = useState(28);
  const [fontWeight, setFontWeight] = useState("700");
  const [color, setColor] = useState("");
  const [textAlign, setTextAlign] = useState<"left" | "center" | "right">("left");

  useEffect(() => {
    if (!widget) return;
    setText(widget.text_content ?? "Title");
    setFontFamily((so.fontFamily as string) ?? "inherit");
    setFontSize((so.fontSize as number) ?? 28);
    setFontWeight((so.fontWeight as string) ?? "700");
    setColor((so.color as string) ?? "");
    setTextAlign((so.textAlign as "left" | "center" | "right") ?? "left");
  }, [widget]);

  function handleSave() {
    onSave({
      text_content: text,
      style_overrides: {
        ...so,
        fontFamily,
        fontSize,
        fontWeight,
        color: color || undefined,
        textAlign,
      },
    });
  }

  return (
    <Dialog open={!!widget} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Title</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Text</label>
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Title"
              className="text-lg font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Font</label>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Size</label>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={14}
                  max={64}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="w-8 text-center text-xs text-muted-foreground">{fontSize}</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Weight</label>
            <div className="flex gap-1.5">
              {FONT_WEIGHTS.map((w) => (
                <button
                  key={w.value}
                  type="button"
                  onClick={() => setFontWeight(w.value)}
                  className={cn(
                    "rounded-md border px-3 py-1 text-sm transition-colors",
                    fontWeight === w.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-accent"
                  )}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Color</label>
            <div className="flex items-center gap-2">
              <div className="flex flex-wrap gap-1.5">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full border-2 transition-transform hover:scale-110",
                      color === c ? "border-primary scale-110" : "border-border"
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <Input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="#000000"
                className="ml-2 h-8 w-24 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Alignment</label>
            <div className="flex gap-1.5">
              {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(
                ([align, Icon]) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() => setTextAlign(align)}
                    className={cn(
                      "rounded-md border p-2 transition-colors",
                      textAlign === align
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-accent"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                )
              )}
            </div>
          </div>

          <div
            className="rounded-md border bg-muted/30 p-3"
            style={{
              fontFamily: fontFamily === "inherit" ? undefined : fontFamily,
              fontSize: `${fontSize}px`,
              fontWeight: Number(fontWeight),
              color: color || undefined,
              textAlign,
            }}
          >
            {text || "Preview"}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave}>Save</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
