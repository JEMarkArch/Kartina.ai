"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, CheckCircle2 } from "lucide-react";
import UploadDropzone from "./UploadDropzone";
import PreviewTable from "./PreviewTable";
import { parseFile } from "@/lib/parsers";

type Step = "upload" | "preview" | "uploading" | "done";

interface ParsedData {
  headers: string[];
  rows: unknown[][];
  fileName: string;
}

interface UploadDialogProps {
  trigger?: ReactNode;
  children?: ReactNode;
  datasetId?: string;
  datasetName?: string;
}

export default function UploadDialog({
  trigger,
  children,
  datasetId: existingDatasetId,
  datasetName: existingDatasetName,
}: UploadDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [parsedData, setParsedData] = useState<ParsedData[]>([]);
  const [datasetName, setDatasetName] = useState(existingDatasetName ?? "");
  const [columnTypes, setColumnTypes] = useState<Record<string, string>>({});
  const [newDatasetId, setNewDatasetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const isAddingToExisting = !!existingDatasetId;

  function reset() {
    setStep("upload");
    setFiles([]);
    setParsedData([]);
    setDatasetName(existingDatasetName ?? "");
    setColumnTypes({});
    setNewDatasetId(null);
    setError(null);
    setWarnings([]);
  }

  async function handleFilesAccepted(accepted: File[]) {
    setFiles(accepted);

    const parsed: ParsedData[] = await Promise.all(
      accepted.map(async (f) => {
        const { headers, rows } = await parseFile(f);
        return { headers, rows, fileName: f.name };
      })
    );

    setParsedData(parsed);

    const defaultTypes: Record<string, string> = {};
    for (const p of parsed) {
      for (const h of p.headers) {
        if (!defaultTypes[h]) {
          defaultTypes[h] = inferType(p.rows, p.headers.indexOf(h));
        }
      }
    }
    setColumnTypes(defaultTypes);

    if (!datasetName && accepted.length > 0) {
      setDatasetName(accepted[0].name.replace(/\.[^.]+$/, ""));
    }

    setStep("preview");
  }

  function handleColumnTypeChange(col: string, type: string) {
    setColumnTypes((prev) => ({ ...prev, [col]: type }));
  }

  async function handleUpload() {
    setStep("uploading");
    setError(null);

    try {
      const formData = new FormData();
      formData.append("columnTypes", JSON.stringify(columnTypes));
      for (const f of files) {
        formData.append("files", f);
      }

      if (isAddingToExisting) {
        formData.append("existingDatasetId", existingDatasetId);
      } else {
        formData.append("datasetName", datasetName);
      }

      const res = await fetch("/api/datasets/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Upload failed");
      }

      const data = await res.json();
      setNewDatasetId(data.datasetId);
      if (data.warnings?.length) {
        setWarnings(data.warnings);
      }
      if (!data.sources || data.sources.length === 0) {
        throw new Error(
          data.warnings?.join("; ") || "Upload failed — no data was saved"
        );
      }
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      setStep("preview");
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && step === "done") {
      router.refresh();
    }
    setOpen(next);
    if (!next) reset();
  }

  const triggerContent = trigger ?? children;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {triggerContent && <DialogTrigger>{triggerContent}</DialogTrigger>}

      <DialogContent className={step === "preview" ? "max-w-4xl" : "max-w-lg"}>
        <DialogHeader>
          <DialogTitle>
            {step === "upload" && (isAddingToExisting ? "Add Data Source" : "Upload Data")}
            {step === "preview" && "Preview & Configure"}
            {step === "uploading" && "Uploading..."}
            {step === "done" && "Upload Complete"}
          </DialogTitle>
        </DialogHeader>

        {step === "upload" && (
          <UploadDropzone onFilesAccepted={handleFilesAccepted} />
        )}

        {step === "preview" && (
          <div className="space-y-4">
            {!isAddingToExisting && (
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Dataset Name
                </label>
                <Input
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  placeholder="My Dataset"
                />
              </div>
            )}

            {isAddingToExisting && (
              <p className="text-sm text-muted-foreground">
                Adding to <strong>{existingDatasetName}</strong>
              </p>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300">
                {error}
              </div>
            )}

            {parsedData.map((pd) => (
              <div key={pd.fileName} className="space-y-2">
                <h4 className="text-sm font-medium">{pd.fileName}</h4>
                <PreviewTable
                  headers={pd.headers}
                  rows={pd.rows}
                  columnTypes={columnTypes}
                  onColumnTypeChange={handleColumnTypeChange}
                />
              </div>
            ))}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStep("upload")}>
                Back
              </Button>
              <Button
                onClick={handleUpload}
                disabled={!isAddingToExisting && !datasetName.trim()}
              >
                {isAddingToExisting ? "Add Source" : "Upload"}
              </Button>
            </div>
          </div>
        )}

        {step === "uploading" && (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              Uploading your data...
            </p>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center gap-3 py-8">
            <CheckCircle2 className="h-8 w-8 text-green-500" />
            <p className="text-sm font-medium">
              {isAddingToExisting
                ? "Data source added!"
                : "Dataset uploaded successfully!"}
            </p>
            {warnings.length > 0 && (
              <div className="w-full rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                <p className="font-medium">Warnings:</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {newDatasetId && !isAddingToExisting && (
              <a
                href={`/datasets/${newDatasetId}`}
                className="text-sm text-primary underline"
              >
                View Dataset
              </a>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function inferType(rows: unknown[][], colIndex: number): string {
  const sample = rows.slice(0, 20).map((r) => r[colIndex]);
  const nonNull = sample.filter((v) => v != null && v !== "");

  if (nonNull.length === 0) return "string";

  if (nonNull.every((v) => typeof v === "boolean" || v === "true" || v === "false")) {
    return "boolean";
  }

  if (nonNull.every((v) => !isNaN(Number(v)) && v !== "")) {
    return "number";
  }

  const datePattern = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
  if (nonNull.every((v) => datePattern.test(String(v)))) {
    return "date";
  }

  return "string";
}
