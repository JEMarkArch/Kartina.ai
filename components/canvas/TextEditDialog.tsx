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
import { Textarea } from "@/components/ui/textarea";
import { AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Widget } from "./useCanvasStore";

const FONT_FAMILIES = [
  { label: "Default (Inter)", value: "inherit" },
  { label: "Serif", value: "Georgia, serif" },
  { label: "Mono", value: "ui-monospace, monospace" },
  { label: "Sans Condensed", value: "'Arial Narrow', sans-serif" },
] as const;

const COLOR_PRESETS = [
  "#000000", "#374151", "#6b7280", "#dc2626",
  "#ea580c", "#ca8a04", "#16a34a", "#2563eb",
  "#7c3aed", "#db2777", "#ffffff",
];

const LINE_HEIGHTS = [
  { label: "Tight", value: 1.25 },
  { label: "Normal", value: 1.5 },
  { label: "Relaxed", value: 1.75 },
  { label: "Loose", value: 2 },
] as const;

interface TextEditDialogProps {
  widget: Widget | null;
  onClose: () => void;
  onSave: (updates: { text_content: string; style_overrides: Record<string, unknown> }) => void;
}

export default function TextEditDialog({ widget, onClose, onSave }: TextEditDialogProps) {
  const so = (widget?.style_overrides ?? {}) as Record<string, unknown>;

  const [text, setText] = useState("");
  const [fontFamily, setFontFamily] = useState("inherit");
  const [fontSize, setFontSize] = useState(14);
  const [color, setColor] = useState("");
  const [textAlign, setTextAlign] = useState<"left" | "center" | "right">("left");
  const [lineHeight, setLineHeight] = useState(1.5);

  useEffect(() => {
    if (!widget) return;
    setText(widget.text_content ?? "");
    setFontFamily((so.fontFamily as string) ?? "inherit");
    setFontSize((so.fontSize as number) ?? 14);
    setColor((so.color as string) ?? "");
    setTextAlign((so.textAlign as "left" | "center" | "right") ?? "left");
    setLineHeight((so.lineHeight as number) ?? 1.5);
  }, [widget]);

  function handleSave() {
    onSave({
      text_content: text,
      style_overrides: {
        ...so,
        fontFamily,
        fontSize,
        color: color || undefined,
        textAlign,
        lineHeight,
      },
    });
  }

  return (
    <Dialog open={!!widget} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Text Block</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Content</label>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter text..."
              className="min-h-[100px] text-sm"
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
                  min={10}
                  max={32}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="w-8 text-center text-xs text-muted-foreground">{fontSize}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Line Height</label>
              <div className="flex gap-1.5">
                {LINE_HEIGHTS.map((lh) => (
                  <button
                    key={lh.value}
                    type="button"
                    onClick={() => setLineHeight(lh.value)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-xs transition-colors",
                      lineHeight === lh.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    {lh.label}
                  </button>
                ))}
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

          <div
            className="max-h-24 overflow-auto rounded-md border bg-muted/30 p-3"
            style={{
              fontFamily: fontFamily === "inherit" ? undefined : fontFamily,
              fontSize: `${fontSize}px`,
              color: color || undefined,
              textAlign,
              lineHeight,
            }}
          >
            <p className="whitespace-pre-wrap">{text || "Preview text..."}</p>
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
