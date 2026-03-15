"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";

interface EditMessageInlineProps {
  originalContent: string;
  onSave: (newContent: string) => void;
  onCancel: () => void;
}

export default function EditMessageInline({
  originalContent,
  onSave,
  onCancel,
}: EditMessageInlineProps) {
  const [content, setContent] = useState(originalContent);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.selectionStart = el.value.length;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  const handleInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 300)}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onCancel();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (content.trim() && content.trim() !== originalContent.trim()) {
        onSave(content.trim());
      }
    }
  };

  return (
    <div className="w-full space-y-2">
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        rows={1}
        className="w-full resize-none rounded-lg border bg-background px-4 py-2.5 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          onClick={() => {
            if (content.trim() && content.trim() !== originalContent.trim()) {
              onSave(content.trim());
            }
          }}
          disabled={!content.trim() || content.trim() === originalContent.trim()}
        >
          <Check className="mr-1 h-3 w-3" />
          Save & Submit
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <X className="mr-1 h-3 w-3" />
          Cancel
        </Button>
        <span className="text-xs text-muted-foreground">
          Ctrl+Enter to save, Esc to cancel
        </span>
      </div>
    </div>
  );
}
