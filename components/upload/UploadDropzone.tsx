"use client";

import { useDropzone } from "react-dropzone";
import { Upload, File as FileIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ACCEPT = {
  "text/csv": [".csv", ".tsv"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.ms-excel": [".xls"],
  "application/json": [".json"],
  "application/xml": [".xml"],
  "text/xml": [".xml"],
};

const MAX_SIZE = 100 * 1024 * 1024; // 100MB

interface UploadDropzoneProps {
  onFilesAccepted: (files: File[]) => void;
}

export default function UploadDropzone({ onFilesAccepted }: UploadDropzoneProps) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT,
    maxSize: MAX_SIZE,
    onDropAccepted: onFilesAccepted,
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-4 rounded-lg border-2 border-dashed p-12 transition-colors",
        isDragActive
          ? "border-blue-500 bg-blue-500/5"
          : "border-muted-foreground/25 hover:border-muted-foreground/50"
      )}
    >
      <input {...getInputProps()} />
      <Upload
        className={cn(
          "h-10 w-10",
          isDragActive ? "text-blue-500" : "text-muted-foreground"
        )}
      />
      <div className="text-center">
        <p className="text-sm font-medium">
          Drag & drop files here, or click to browse
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Supports CSV, TSV, Excel, JSON, XML
        </p>
      </div>
      <div className="flex gap-2 text-muted-foreground">
        {["CSV", "XLSX", "JSON", "XML"].map((type) => (
          <span
            key={type}
            className="flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs"
          >
            <FileIcon className="h-3 w-3" />
            {type}
          </span>
        ))}
      </div>
    </div>
  );
}
