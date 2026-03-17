"use client";

import {
  useState,
  useCallback,
  useRef,
  type KeyboardEvent,
  type ChangeEvent,
} from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { X, Trash2, Upload, Download } from "lucide-react";

interface LevelValueEditorProps {
  values: string[];
  onChange: (values: string[]) => void;
}

export function LevelValueEditor({ values, onChange }: LevelValueEditorProps) {
  const [inputValue, setInputValue] = useState("");
  const [filter, setFilter] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addValues = useCallback(
    (raw: string) => {
      const newValues = raw
        .split(/\n/)
        .map((v) => v.trim())
        .filter((v) => v.length > 0 && !values.includes(v));
      if (newValues.length > 0) {
        onChange([...values, ...newValues]);
      }
    },
    [values, onChange]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && inputValue.trim()) {
      e.preventDefault();
      addValues(inputValue);
      setInputValue("");
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes("\n")) {
      e.preventDefault();
      addValues(pasted);
      setInputValue("");
    }
  };

  const handleFileUpload = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = ev.target?.result as string;
        if (!text) return;
        const lines = text
          .split(/[\r\n]+/)
          .map((l) => {
            let val = l.trim();
            if (val.startsWith('"') && val.endsWith('"')) {
              val = val.slice(1, -1);
            }
            return val;
          })
          .filter((l) => l.length > 0 && !values.includes(l));
        if (lines.length > 0) {
          onChange([...values, ...lines]);
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    },
    [values, onChange]
  );

  const handleExport = useCallback(() => {
    const csv = values.join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "validation_list.csv";
    a.click();
    URL.revokeObjectURL(url);
  }, [values]);

  const removeValue = (val: string) => {
    onChange(values.filter((v) => v !== val));
  };

  const filteredValues = filter
    ? values.filter((v) => v.toLowerCase().includes(filter.toLowerCase()))
    : values;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Type value + Enter (or paste multiple)"
          className="flex-1"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.txt,.tsv"
          onChange={handleFileUpload}
          className="hidden"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          title="Upload CSV list"
        >
          <Upload className="mr-1 h-3 w-3" />
          Upload
        </Button>
        {values.length > 0 && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              title="Export validation list"
            >
              <Download className="mr-1 h-3 w-3" />
              Export
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange([])}
              className="text-destructive"
            >
              <Trash2 className="h-3 w-3" />
              Clear all
            </Button>
          </>
        )}
      </div>

      {values.length > 10 && (
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search values..."
          className="h-7 text-xs"
        />
      )}

      {filteredValues.length > 0 && (
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
          {filteredValues.map((val) => (
            <span
              key={val}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground"
            >
              {val}
              <button
                type="button"
                onClick={() => removeValue(val)}
                className="rounded-full p-0.5 hover:bg-destructive/20"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {values.length} value{values.length !== 1 ? "s" : ""}
        {filter && ` (${filteredValues.length} shown)`}
      </p>
    </div>
  );
}
