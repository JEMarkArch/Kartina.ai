"use client";

import { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { Widget } from "./useCanvasStore";

const OBJECT_FIT_OPTIONS = [
  { label: "Cover", value: "cover" },
  { label: "Contain", value: "contain" },
  { label: "Fill", value: "fill" },
] as const;

const BORDER_RADIUS_OPTIONS = [
  { label: "None", value: 0 },
  { label: "Small", value: 4 },
  { label: "Medium", value: 8 },
  { label: "Large", value: 16 },
  { label: "Full", value: 9999 },
] as const;

interface ImageEditDialogProps {
  widget: Widget | null;
  dashboardId?: string;
  ownerId?: string;
  onClose: () => void;
  onSave: (updates: { chart_config: Record<string, unknown>; text_content: string | null; style_overrides: Record<string, unknown> }) => void;
}

export default function ImageEditDialog({ widget, dashboardId, ownerId, onClose, onSave }: ImageEditDialogProps) {
  const so = (widget?.style_overrides ?? {}) as Record<string, unknown>;

  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [altText, setAltText] = useState("");
  const [objectFit, setObjectFit] = useState<string>("cover");
  const [borderRadius, setBorderRadius] = useState(0);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!widget) return;
    setUrl((widget.chart_config?.url as string) ?? "");
    setCaption(widget.text_content ?? "");
    setAltText((so.altText as string) ?? "");
    setObjectFit((so.objectFit as string) ?? "cover");
    setBorderRadius((so.borderRadius as number) ?? 0);
  }, [widget]);

  async function handleUpload(file: File) {
    if (!dashboardId || !ownerId) return;
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `dashboard-images/${ownerId}/${dashboardId}/${crypto.randomUUID()}-${file.name}`;
      const { error } = await supabase.storage
        .from("datasets")
        .upload(path, file, { upsert: true });
      if (error) {
        toast.error("Upload failed");
        return;
      }
      const { data: { publicUrl } } = supabase.storage.from("datasets").getPublicUrl(path);
      setUrl(publicUrl);
    } finally {
      setUploading(false);
    }
  }

  function handleSave() {
    onSave({
      chart_config: { url },
      text_content: caption || null,
      style_overrides: {
        ...so,
        altText: altText || undefined,
        objectFit,
        borderRadius,
      },
    });
  }

  return (
    <Dialog open={!!widget} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Image</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Image URL</label>
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          {dashboardId && ownerId && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Or upload</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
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
          )}

          {url && (
            <img
              src={url}
              alt={altText || "Preview"}
              className="h-32 w-full rounded border"
              style={{
                objectFit: objectFit as React.CSSProperties["objectFit"],
                borderRadius: borderRadius === 9999 ? "9999px" : `${borderRadius}px`,
              }}
            />
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Caption</label>
            <Input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Image caption..."
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Alt Text</label>
            <Input
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="Describe the image for accessibility..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Object Fit</label>
              <div className="flex gap-1.5">
                {OBJECT_FIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setObjectFit(opt.value)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-xs transition-colors",
                      objectFit === opt.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Corners</label>
              <div className="flex gap-1.5">
                {BORDER_RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setBorderRadius(opt.value)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-xs transition-colors",
                      borderRadius === opt.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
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
