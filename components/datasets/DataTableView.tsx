"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Pencil,
  Search,
  X,
  Check,
  Loader2,
  Save,
} from "lucide-react";

interface ColumnMeta {
  name: string;
  original_name: string;
  type: string;
}

interface PendingEdit {
  rowCtid: string;
  column: string;
  originalValue: unknown;
  newValue: string;
  sourceTable?: string;
}

interface DataTableViewProps {
  datasetId: string;
  sourceId?: string;
  sourceName: string;
}

const HIDDEN_COLS = new Set(["id", "owner_id", "_row_ctid", "_source_table"]);

export default function DataTableView({
  datasetId,
  sourceId,
  sourceName,
}: DataTableViewProps) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<ColumnMeta[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editingCell, setEditingCell] = useState<{
    rowIdx: number;
    col: string;
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [pendingEdits, setPendingEdits] = useState<PendingEdit[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  const visibleColumns = columns.filter((c) => !HIDDEN_COLS.has(c.name));

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (sourceId) params.set("sourceId", sourceId);
      if (search) params.set("search", search);

      const res = await fetch(`/api/datasets/${datasetId}/rows?${params}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error ?? "Failed to load data");
      }

      setRows(data.rows ?? []);
      setColumns(data.columns ?? []);
      setTotalRows(data.totalRows ?? 0);
      setTotalPages(data.totalPages ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [datasetId, sourceId, page, pageSize, search]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (editingCell && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingCell]);

  function handleSearch() {
    setPage(1);
    setSearch(searchInput);
  }

  function getRowCtid(row: Record<string, unknown>): string {
    return String(row._row_ctid ?? "");
  }

  function handleCellClick(rowIdx: number, col: string) {
    if (!editMode) return;
    const row = rows[rowIdx];
    const currentVal = String(row[col] ?? "");
    const ctid = getRowCtid(row);

    const pending = pendingEdits.find(
      (e) => e.rowCtid === ctid && e.column === col
    );

    setEditingCell({ rowIdx, col });
    setEditValue(pending?.newValue ?? currentVal);
  }

  function handleCellSave() {
    if (!editingCell) return;
    const row = rows[editingCell.rowIdx];
    const ctid = getRowCtid(row);
    const col = editingCell.col;
    const originalValue = row[col];
    const originalStr = String(originalValue ?? "");
    const sourceTable = getRowSourceTable(row);

    if (editValue !== originalStr) {
      setPendingEdits((prev) => {
        const filtered = prev.filter(
          (e) => !(e.rowCtid === ctid && e.column === col)
        );
        return [
          ...filtered,
          { rowCtid: ctid, column: col, originalValue, newValue: editValue, sourceTable },
        ];
      });
    }

    setEditingCell(null);
  }

  function handleCellCancel() {
    setEditingCell(null);
  }

  function discardEdit(rowCtid: string, column: string) {
    setPendingEdits((prev) =>
      prev.filter((e) => !(e.rowCtid === rowCtid && e.column === column))
    );
  }

  function getRowSourceTable(row: Record<string, unknown>): string | undefined {
    return row._source_table ? String(row._source_table) : undefined;
  }

  async function handleSaveAll() {
    if (pendingEdits.length === 0) return;
    setSaving(true);
    setError(null);

    let failCount = 0;
    for (const edit of pendingEdits) {
      try {
        const res = await fetch(`/api/datasets/${datasetId}/rows`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId,
            sourceTable: edit.sourceTable,
            rowCtid: edit.rowCtid,
            column: edit.column,
            value: edit.newValue,
          }),
        });
        if (!res.ok) failCount++;
      } catch {
        failCount++;
      }
    }

    if (failCount > 0) {
      setError(`${failCount} edit(s) failed to save`);
    }

    setPendingEdits([]);
    setSaving(false);
    await fetchData();
  }

  function getCellPending(
    rowCtid: string,
    col: string
  ): PendingEdit | undefined {
    return pendingEdits.find(
      (e) => e.rowCtid === rowCtid && e.column === col
    );
  }

  function handleToggleEditMode() {
    if (editMode && pendingEdits.length > 0) {
      const discard = confirm(
        `You have ${pendingEdits.length} unsaved edit(s). Discard them?`
      );
      if (!discard) return;
      setPendingEdits([]);
    }
    setEditingCell(null);
    setEditMode(!editMode);
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{sourceName}</h3>
        <Badge variant="secondary" className="text-xs">
          {totalRows.toLocaleString()} rows
        </Badge>
        <Badge variant="secondary" className="text-xs">
          {visibleColumns.length} columns
        </Badge>

        <div className="flex-1" />

        {/* Search */}
        <div className="flex items-center gap-1">
          <Input
            placeholder="Search data…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="h-8 w-48 text-xs"
          />
          {search ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => {
                setSearchInput("");
                setSearch("");
                setPage(1);
              }}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={handleSearch}
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {/* Edit mode toggle */}
        <Button
          variant={editMode ? "default" : "outline"}
          size="sm"
          onClick={handleToggleEditMode}
        >
          <Pencil className="mr-1.5 h-3.5 w-3.5" />
          {editMode ? "Exit Edit Mode" : "Edit Mode"}
        </Button>

        {/* Save all button */}
        {editMode && pendingEdits.length > 0 && (
          <Button size="sm" onClick={handleSaveAll} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-3.5 w-3.5" />
            )}
            Save {pendingEdits.length} Edit{pendingEdits.length !== 1 && "s"}
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Pending edits summary */}
      {editMode && pendingEdits.length > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
            {pendingEdits.length} unsaved change
            {pendingEdits.length !== 1 && "s"}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {pendingEdits.map((edit, i) => {
              const colMeta = columns.find((c) => c.name === edit.column);
              return (
                <Badge
                  key={i}
                  variant="secondary"
                  className="cursor-pointer gap-1 text-[10px]"
                  onClick={() => discardEdit(edit.rowCtid, edit.column)}
                >
                  {colMeta?.original_name ?? edit.column}: &quot;
                  {String(edit.originalValue ?? "").slice(0, 15)}&quot; → &quot;
                  {edit.newValue.slice(0, 15)}&quot;
                  <X className="h-2.5 w-2.5" />
                </Badge>
              );
            })}
          </div>
        </div>
      )}

      {/* Table */}
      <div
        className="overflow-auto rounded border"
        style={{ maxHeight: "70vh" }}
      >
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              <th className="border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                #
              </th>
              {visibleColumns.map((col) => (
                <th
                  key={col.name}
                  className="whitespace-nowrap border-b px-3 py-2 text-left text-xs font-medium"
                >
                  <span>{col.original_name ?? col.name}</span>
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    {col.type}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + 1}
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + 1}
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  {search ? "No rows match your search." : "No data found."}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => {
                const rowNum = (page - 1) * pageSize + rowIdx + 1;
                const rowCtid = getRowCtid(row);
                return (
                  <tr
                    key={rowCtid || `${page}-${rowIdx}`}
                    className="border-b last:border-0 hover:bg-muted/30"
                  >
                    <td className="px-3 py-1.5 text-xs tabular-nums text-muted-foreground">
                      {rowNum}
                    </td>
                    {visibleColumns.map((col) => {
                      const isEditing =
                        editingCell?.rowIdx === rowIdx &&
                        editingCell?.col === col.name;
                      const pending = getCellPending(rowCtid, col.name);
                      const displayValue = pending
                        ? pending.newValue
                        : String(row[col.name] ?? "");

                      return (
                        <td
                          key={col.name}
                          className={`relative max-w-xs px-3 py-1.5 text-xs ${
                            editMode && !isEditing
                              ? "cursor-pointer hover:bg-primary/5"
                              : ""
                          } ${pending ? "bg-amber-50 dark:bg-amber-950/20" : ""}`}
                          onClick={() => handleCellClick(rowIdx, col.name)}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <input
                                ref={editInputRef}
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleCellSave();
                                  if (e.key === "Escape") handleCellCancel();
                                  if (e.key === "Tab") {
                                    e.preventDefault();
                                    handleCellSave();
                                    const colIdx = visibleColumns.findIndex(
                                      (c) => c.name === col.name
                                    );
                                    const nextCol = visibleColumns[colIdx + 1];
                                    if (nextCol) {
                                      setTimeout(() =>
                                        handleCellClick(rowIdx, nextCol.name), 0
                                      );
                                    } else if (rowIdx + 1 < rows.length) {
                                      setTimeout(() =>
                                        handleCellClick(
                                          rowIdx + 1,
                                          visibleColumns[0].name
                                        ), 0
                                      );
                                    }
                                  }
                                }}
                                className="h-6 w-full min-w-[80px] rounded border border-primary bg-background px-1 text-xs outline-none ring-1 ring-primary/30"
                              />
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCellSave();
                                }}
                                className="shrink-0 rounded p-0.5 text-green-600 hover:bg-green-100"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCellCancel();
                                }}
                                className="shrink-0 rounded p-0.5 text-red-500 hover:bg-red-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="block truncate">
                              {displayValue || (
                                <span className="italic text-muted-foreground/50">
                                  null
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {page} of {totalPages} ({totalRows.toLocaleString()} rows)
          </span>

          <div className="flex items-center gap-1">
            <select
              className="h-7 rounded border bg-transparent px-1 text-xs"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={200}>200 / page</option>
            </select>

            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page <= 1}
              onClick={() => setPage(1)}
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
