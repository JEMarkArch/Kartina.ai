"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { X, Plus, CheckCircle, AlertCircle, Loader2 } from "lucide-react";

interface Column {
  name: string;
  type: string;
  source?: string;
}

interface FormulaEditorProps {
  datasetId: string;
  columns: Column[];
  onSave: (formula: {
    name: string;
    expression: string;
    dataType: string;
  }) => void;
  children?: React.ReactNode;
}

interface PreviewRow {
  [key: string]: unknown;
}

interface ValidationState {
  status: "idle" | "validating" | "valid" | "invalid";
  message?: string;
  inferredType?: string;
}

export default function FormulaEditor({
  datasetId,
  columns,
  onSave,
  children,
}: FormulaEditorProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [expression, setExpression] = useState("");
  const [validation, setValidation] = useState<ValidationState>({
    status: "idle",
  });
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [previewColumns, setPreviewColumns] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [filteredColumns, setFilteredColumns] = useState<Column[]>([]);
  const [cursorPos, setCursorPos] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const validateAndPreview = useCallback(
    async (expr: string) => {
      if (!expr.trim()) {
        setValidation({ status: "idle" });
        setPreview([]);
        setPreviewColumns([]);
        return;
      }

      setValidation({ status: "validating" });

      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        const res = await fetch(
          `/api/datasets/${datasetId}/calculated-columns`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session?.access_token}`,
            },
            body: JSON.stringify({ expression: expr, preview: true }),
          }
        );

        const data = await res.json();

        if (!res.ok) {
          setValidation({
            status: "invalid",
            message: data.error || "Invalid expression",
          });
          setPreview([]);
          setPreviewColumns([]);
          return;
        }

        setValidation({
          status: "valid",
          inferredType: data.inferredType || "unknown",
        });
        setPreview(data.previewRows || []);
        setPreviewColumns(data.previewColumns || []);
      } catch {
        setValidation({ status: "invalid", message: "Validation request failed" });
      }
    },
    [datasetId]
  );

  const handleExpressionChange = (value: string) => {
    setExpression(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => validateAndPreview(value), 600);

    const textarea = textareaRef.current;
    if (textarea) {
      const pos = textarea.selectionStart;
      setCursorPos(pos);
      const textBeforeCursor = value.slice(0, pos);
      const lastWord = textBeforeCursor.split(/[\s,()]+/).pop() || "";
      if (lastWord.length > 0) {
        const matches = columns.filter((c) =>
          c.name.toLowerCase().startsWith(lastWord.toLowerCase())
        );
        setFilteredColumns(matches);
        setShowSuggestions(matches.length > 0);
      } else {
        setShowSuggestions(false);
      }
    }
  };

  const insertColumnName = (colName: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const textBeforeCursor = expression.slice(0, cursorPos);
    const textAfterCursor = expression.slice(cursorPos);
    const lastWordStart = textBeforeCursor.search(/[\w.]*$/);
    const newText =
      textBeforeCursor.slice(0, lastWordStart) + colName + textAfterCursor;
    setExpression(newText);
    setShowSuggestions(false);
    textarea.focus();
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleSave = async () => {
    if (!name.trim() || !expression.trim() || validation.status !== "valid") return;

    setSaving(true);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch(
        `/api/datasets/${datasetId}/calculated-columns`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({
            name: name.trim(),
            expression: expression.trim(),
          }),
        }
      );

      if (!res.ok) {
        const data = await res.json();
        setValidation({ status: "invalid", message: data.error });
        return;
      }

      onSave({
        name: name.trim(),
        expression: expression.trim(),
        dataType: validation.inferredType || "unknown",
      });
      setOpen(false);
      setName("");
      setExpression("");
      setValidation({ status: "idle" });
      setPreview([]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button variant="outline" size="sm">
            <Plus className="mr-1 h-3 w-3" />
            Calculated Column
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create Calculated Column</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="col-name">Column Name</Label>
            <Input
              id="col-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. revenue_per_unit"
              className="mt-1"
            />
          </div>

          <div className="relative">
            <Label htmlFor="col-formula">SQL Expression</Label>
            <textarea
              ref={textareaRef}
              id="col-formula"
              value={expression}
              onChange={(e) => handleExpressionChange(e.target.value)}
              placeholder='e.g. price * quantity or EXTRACT(YEAR FROM "order_date")'
              rows={4}
              className="mt-1 w-full rounded-md border bg-muted/50 px-3 py-2 font-mono text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
            />

            {showSuggestions && filteredColumns.length > 0 && (
              <div className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
                {filteredColumns.map((col) => (
                  <button
                    key={col.name}
                    className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-accent"
                    onClick={() => insertColumnName(col.name)}
                  >
                    <span className="font-mono">{col.name}</span>
                    <Badge variant="secondary" className="text-xs">
                      {col.type}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm">
            {validation.status === "validating" && (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                <span className="text-muted-foreground">Validating...</span>
              </>
            )}
            {validation.status === "valid" && (
              <>
                <CheckCircle className="h-4 w-4 text-green-500" />
                <span className="text-green-600">Valid</span>
                {validation.inferredType && (
                  <Badge variant="secondary">{validation.inferredType}</Badge>
                )}
              </>
            )}
            {validation.status === "invalid" && (
              <>
                <AlertCircle className="h-4 w-4 text-destructive" />
                <span className="text-destructive">{validation.message}</span>
              </>
            )}
          </div>

          {preview.length > 0 && previewColumns.length > 0 && (
            <div>
              <Label>Preview (first 10 rows)</Label>
              <div className="mt-1 max-h-48 overflow-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      {previewColumns.map((col) => (
                        <th
                          key={col}
                          className="px-3 py-1.5 text-left font-medium"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row, i) => (
                      <tr key={i} className="border-t">
                        {previewColumns.map((col) => (
                          <td key={col} className="px-3 py-1 font-mono text-xs">
                            {row[col] != null ? String(row[col]) : "NULL"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={
                !name.trim() ||
                !expression.trim() ||
                validation.status !== "valid" ||
                saving
              }
            >
              {saving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Save Column
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
