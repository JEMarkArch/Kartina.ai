"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import ChatLayout from "./ChatLayout";
import {
  Database,
  Search,
  MessageSquare,
  ChevronDown,
  ChevronRight,
  Check,
  Layers,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SourceOption {
  id: string;
  fileName: string;
  tableName: string;
  rowCount: number;
}

interface DatasetOption {
  id: string;
  name: string;
  sources: SourceOption[];
}

/**
 * Represents what the user is chatting with.
 * - datalake: all datasets
 * - dataset: a single dataset (all its sources)
 * - file: a single data source within a dataset
 */
interface ChatTarget {
  type: "datalake" | "dataset" | "file";
  datasetId: string | null;
  sourceId?: string;
  label: string;
}

interface ChatPageClientProps {
  datasets: DatasetOption[];
  userId: string;
  initialDatasetId?: string;
}

const DATALAKE_TARGET: ChatTarget = {
  type: "datalake",
  datasetId: null,
  label: "Data Lake",
};

function targetKey(t: ChatTarget): string {
  if (t.type === "datalake") return "__datalake__";
  if (t.type === "file") return `file:${t.sourceId}`;
  return `ds:${t.datasetId}`;
}

export default function ChatPageClient({
  datasets,
  userId,
  initialDatasetId,
}: ChatPageClientProps) {
  const [target, setTarget] = useState<ChatTarget | null>(
    initialDatasetId
      ? {
          type: "dataset",
          datasetId: initialDatasetId,
          label:
            datasets.find((d) => d.id === initialDatasetId)?.name ??
            "Dataset",
        }
      : null
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedDs, setExpandedDs] = useState<Set<string>>(new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return datasets;
    const q = search.toLowerCase();
    return datasets.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.sources.some((s) => s.fileName.toLowerCase().includes(q))
    );
  }, [datasets, search]);

  useEffect(() => {
    if (!pickerOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setPickerOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [pickerOpen]);

  function handleSelect(t: ChatTarget) {
    setTarget(t);
    setPickerOpen(false);
    setSearch("");
  }

  function toggleExpand(dsId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setExpandedDs((prev) => {
      const next = new Set(prev);
      if (next.has(dsId)) next.delete(dsId);
      else next.add(dsId);
      return next;
    });
  }

  function renderTargetList(inDropdown: boolean) {
    const datalakeMatch =
      !search.trim() || "data lake".includes(search.toLowerCase());

    return (
      <>
        {/* Data Lake option */}
        {datalakeMatch && (
          <button
            onClick={() => handleSelect(DATALAKE_TARGET)}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg text-left transition-colors hover:bg-accent",
              inDropdown ? "px-2.5 py-2 text-sm" : "border p-3",
              target?.type === "datalake" && inDropdown && "bg-accent"
            )}
          >
            <div
              className={cn(
                "flex shrink-0 items-center justify-center rounded-lg",
                inDropdown
                  ? "h-6 w-6"
                  : "h-9 w-9 bg-indigo-500/10"
              )}
            >
              <Layers
                className={cn(
                  "text-indigo-500",
                  inDropdown ? "h-3.5 w-3.5" : "h-4 w-4"
                )}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className={cn("font-medium", inDropdown ? "text-sm" : "text-sm")}>
                Data Lake
              </p>
              {!inDropdown && (
                <p className="text-xs text-muted-foreground">
                  Chat across all your datasets
                </p>
              )}
            </div>
            {inDropdown && target?.type === "datalake" && (
              <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
            )}
          </button>
        )}

        {/* Datasets */}
        {filtered.map((d) => {
          const isExpanded = expandedDs.has(d.id);
          const hasSources = d.sources.length > 1;

          return (
            <div key={d.id}>
              <div className="flex items-center">
                {hasSources && (
                  <button
                    onClick={(e) => toggleExpand(d.id, e)}
                    className={cn(
                      "flex shrink-0 items-center justify-center rounded transition-colors hover:bg-accent",
                      inDropdown ? "h-6 w-6" : "h-7 w-7"
                    )}
                  >
                    <ChevronRight
                      className={cn(
                        "h-3 w-3 text-muted-foreground transition-transform",
                        isExpanded && "rotate-90"
                      )}
                    />
                  </button>
                )}
                <button
                  onClick={() =>
                    handleSelect({
                      type: "dataset",
                      datasetId: d.id,
                      label: d.name,
                    })
                  }
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition-colors hover:bg-accent",
                    inDropdown ? "px-2.5 py-2 text-sm" : "border p-3",
                    !hasSources && (inDropdown ? "ml-6" : "ml-7"),
                    target?.type === "dataset" &&
                      target.datasetId === d.id &&
                      inDropdown &&
                      "bg-accent"
                  )}
                >
                  <div
                    className={cn(
                      "flex shrink-0 items-center justify-center rounded-lg",
                      inDropdown ? "h-6 w-6" : "h-9 w-9 bg-primary/10"
                    )}
                  >
                    <Database
                      className={cn(
                        "text-primary",
                        inDropdown ? "h-3.5 w-3.5" : "h-4 w-4"
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.name}</p>
                    {!inDropdown && (
                      <p className="text-xs text-muted-foreground">
                        {d.sources.length} source{d.sources.length !== 1 ? "s" : ""}
                      </p>
                    )}
                  </div>
                  {inDropdown &&
                    target?.type === "dataset" &&
                    target.datasetId === d.id && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                    )}
                </button>
              </div>

              {/* Expanded file list */}
              {isExpanded &&
                d.sources.map((s) => (
                  <button
                    key={s.id}
                    onClick={() =>
                      handleSelect({
                        type: "file",
                        datasetId: d.id,
                        sourceId: s.id,
                        label: s.fileName,
                      })
                    }
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg text-left transition-colors hover:bg-accent",
                      inDropdown
                        ? "py-1.5 pl-12 pr-2.5 text-xs"
                        : "ml-7 border-l py-1.5 pl-6 pr-3 text-sm"
                    )}
                  >
                    <FileSpreadsheet
                      className={cn(
                        "shrink-0 text-muted-foreground",
                        inDropdown ? "h-3 w-3" : "h-3.5 w-3.5"
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {s.fileName}
                    </span>
                    {!inDropdown && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {s.rowCount.toLocaleString()} rows
                      </span>
                    )}
                    {inDropdown &&
                      target?.type === "file" &&
                      target.sourceId === s.id && (
                        <Check className="h-3 w-3 shrink-0 text-primary" />
                      )}
                  </button>
                ))}
            </div>
          );
        })}

        {filtered.length === 0 && !datalakeMatch && (
          <p
            className={cn(
              "text-center text-muted-foreground",
              inDropdown ? "py-4 text-xs" : "py-6 text-sm"
            )}
          >
            {datasets.length === 0
              ? "No datasets yet. Upload data first."
              : "No datasets match your search."}
          </p>
        )}
      </>
    );
  }

  // Landing page — no target selected
  if (!target) {
    return (
      <div className="flex h-[calc(100vh-64px)] flex-col items-center justify-center gap-6 px-4">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <MessageSquare className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-2xl font-bold">Chat with your Data</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Ask questions, run SQL, and create charts. Pick a scope to get
            started.
          </p>
        </div>

        <div className="w-full max-w-md space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border bg-background px-3 py-2.5 pl-9 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              autoFocus
            />
          </div>
          <div className="max-h-[400px] space-y-1 overflow-y-auto">
            {renderTargetList(false)}
          </div>
        </div>
      </div>
    );
  }

  // Active chat with target selected
  const targetIcon =
    target.type === "datalake" ? (
      <Layers className="h-3.5 w-3.5 text-indigo-500" />
    ) : target.type === "file" ? (
      <FileSpreadsheet className="h-3.5 w-3.5 text-muted-foreground" />
    ) : (
      <Database className="h-3.5 w-3.5 text-muted-foreground" />
    );

  return (
    <div className="flex h-[calc(100vh-64px)] flex-col overflow-hidden">
      {/* Target switcher bar */}
      <div className="flex items-center gap-2 border-b px-4 py-1.5">
        <div className="relative" ref={dropdownRef}>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-sm font-medium"
            onClick={() => {
              setPickerOpen(!pickerOpen);
              if (pickerOpen) setSearch("");
            }}
          >
            {targetIcon}
            {target.label}
            <ChevronDown className="h-3 w-3 text-muted-foreground" />
          </Button>

          {pickerOpen && (
            <div className="absolute left-0 top-full z-50 mt-1 w-80 overflow-hidden rounded-lg border bg-popover shadow-lg">
              <div className="border-b p-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full rounded-md border bg-background px-2.5 py-1.5 pl-8 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    autoFocus
                  />
                </div>
              </div>
              <div className="max-h-[280px] overflow-y-auto p-1">
                {renderTargetList(true)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ChatLayout keyed by target to force clean remount on switch */}
      <div className="flex-1 overflow-hidden">
        <ChatLayout
          key={targetKey(target)}
          dataset={{
            id: target.datasetId ?? "__datalake__",
            name: target.label,
            dataSources: [],
            columnLinks: [],
            viewName: "",
          }}
          userId={userId}
          datalake={target.type === "datalake"}
          sourceId={target.sourceId}
        />
      </div>
    </div>
  );
}
