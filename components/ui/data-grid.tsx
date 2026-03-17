"use client";

import {
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
} from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  type ColumnResizeMode,
  type Header,
  type FilterFn,
  type Row,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter,
  X,
  ChevronDown,
} from "lucide-react";

export interface DateTimeFormatConfig {
  displayFormat: string | null;
  formatLocale: string | null;
}

const LOCALE_MAP: Record<string, string> = {
  us: "en-US",
  eu: "de-DE",
  iso: "sv-SE",
  uk: "en-GB",
};

export function formatDateTimeValue(
  value: unknown,
  config?: DateTimeFormatConfig | null
): string {
  if (value == null || value === "") return "";
  const str = String(value);

  try {
    const date = new Date(str);
    if (isNaN(date.getTime())) return str;

    const displayFormat = config?.displayFormat ?? "date_only";
    const intlLocale = LOCALE_MAP[config?.formatLocale ?? "us"] ?? "en-US";
    const opts: Intl.DateTimeFormatOptions =
      displayFormat === "date_time"
        ? {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }
        : { year: "numeric", month: "2-digit", day: "2-digit" };

    return new Intl.DateTimeFormat(intlLocale, opts).format(date);
  } catch {
    return str;
  }
}

export interface DataGridColumn {
  id: string;
  header: string;
  accessorKey?: string;
  type?: string;
  dateTimeFormat?: DateTimeFormatConfig | null;
  cell?: (value: unknown, row: Record<string, unknown>) => React.ReactNode;
  enableSorting?: boolean;
  enableColumnFilter?: boolean;
  size?: number;
  minSize?: number;
  maxSize?: number;
  meta?: Record<string, unknown>;
}

interface DataGridProps {
  columns: DataGridColumn[];
  data: Record<string, unknown>[];
  enableSorting?: boolean;
  enableFiltering?: boolean;
  enableColumnResizing?: boolean;
  showRowNumbers?: boolean;
  maxHeight?: string;
  className?: string;
  compact?: boolean;
  stickyHeader?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: Record<string, unknown>, index: number) => void;
  rowClassName?: (row: Record<string, unknown>, index: number) => string;
}

const DATE_TYPE_PATTERNS = [
  "date",
  "timestamp",
  "timestamptz",
  "time",
  "timetz",
  "datetime",
];

const NUMERIC_TYPE_PATTERNS = [
  "integer", "int", "int2", "int4", "int8",
  "bigint", "smallint", "serial", "bigserial",
  "numeric", "decimal", "real",
  "float", "float4", "float8",
  "double precision", "double",
  "number", "money",
];

function isDateType(type?: string): boolean {
  if (!type) return false;
  const t = type.toLowerCase().trim();
  return DATE_TYPE_PATTERNS.some((p) => t === p || t.startsWith(p));
}

function isNumericType(type?: string): boolean {
  if (!type) return false;
  const t = type.toLowerCase().trim();
  return NUMERIC_TYPE_PATTERNS.some((p) => t === p || t.startsWith(p));
}

function getColumnFilterType(type?: string): "number" | "date" | "text" {
  if (isNumericType(type)) return "number";
  if (isDateType(type)) return "date";
  return "text";
}

type NumericOp = "eq" | "gt" | "gte" | "lt" | "lte" | "neq";

interface NumericFilterValue {
  op: NumericOp;
  value: string;
}

interface DateFilterValue {
  from: string;
  to: string;
}

const numericFilterFn: FilterFn<Record<string, unknown>> = (
  row: Row<Record<string, unknown>>,
  columnId: string,
  filterValue: NumericFilterValue
) => {
  if (!filterValue?.value) return true;
  const cellVal = Number(row.getValue(columnId));
  if (isNaN(cellVal)) return false;
  const cmp = Number(filterValue.value);
  if (isNaN(cmp)) return true;
  switch (filterValue.op) {
    case "eq": return cellVal === cmp;
    case "neq": return cellVal !== cmp;
    case "gt": return cellVal > cmp;
    case "gte": return cellVal >= cmp;
    case "lt": return cellVal < cmp;
    case "lte": return cellVal <= cmp;
    default: return true;
  }
};

const dateFilterFn: FilterFn<Record<string, unknown>> = (
  row: Row<Record<string, unknown>>,
  columnId: string,
  filterValue: DateFilterValue
) => {
  if (!filterValue?.from && !filterValue?.to) return true;
  const raw = row.getValue(columnId);
  if (raw == null || raw === "") return false;
  const cellDate = new Date(String(raw));
  if (isNaN(cellDate.getTime())) return false;

  if (filterValue.from) {
    const fromDate = new Date(filterValue.from);
    if (!isNaN(fromDate.getTime()) && cellDate < fromDate) return false;
  }
  if (filterValue.to) {
    const toDate = new Date(filterValue.to + "T23:59:59");
    if (!isNaN(toDate.getTime()) && cellDate > toDate) return false;
  }
  return true;
};

const OP_LABELS: Record<NumericOp, string> = {
  eq: "=",
  neq: "≠",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
};

// ─── Typed Filter Components ────────────────────────────────────

function NumericFilterInput({
  header,
  onClear,
}: {
  header: Header<Record<string, unknown>, unknown>;
  onClear: () => void;
}) {
  const filterValue = header.column.getFilterValue() as NumericFilterValue | undefined;
  const [op, setOp] = useState<NumericOp>(filterValue?.op ?? "gte");
  const [val, setVal] = useState(filterValue?.value ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const apply = useCallback(
    (newOp: NumericOp, newVal: string) => {
      if (!newVal) {
        header.column.setFilterValue(undefined);
      } else {
        header.column.setFilterValue({ op: newOp, value: newVal });
      }
    },
    [header.column]
  );

  return (
    <div
      className="mt-1 flex items-center gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      <select
        value={op}
        onChange={(e) => {
          const newOp = e.target.value as NumericOp;
          setOp(newOp);
          apply(newOp, val);
        }}
        className="h-5 rounded border border-border bg-background px-0.5 text-[10px] outline-none"
      >
        {Object.entries(OP_LABELS).map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>
      <input
        ref={inputRef}
        type="number"
        value={val}
        onChange={(e) => {
          setVal(e.target.value);
          apply(op, e.target.value);
        }}
        placeholder="value"
        className="h-5 w-full min-w-[40px] rounded border border-border bg-background px-1 text-[10px] outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
      />
      <button
        type="button"
        onClick={() => {
          header.column.setFilterValue(undefined);
          setVal("");
          onClear();
        }}
        className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
        title="Clear filter"
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </div>
  );
}

function DateFilterInput({
  header,
  onClear,
}: {
  header: Header<Record<string, unknown>, unknown>;
  onClear: () => void;
}) {
  const filterValue = header.column.getFilterValue() as DateFilterValue | undefined;
  const [from, setFrom] = useState(filterValue?.from ?? "");
  const [to, setTo] = useState(filterValue?.to ?? "");

  const apply = useCallback(
    (newFrom: string, newTo: string) => {
      if (!newFrom && !newTo) {
        header.column.setFilterValue(undefined);
      } else {
        header.column.setFilterValue({ from: newFrom, to: newTo });
      }
    },
    [header.column]
  );

  return (
    <div
      className="mt-1 flex flex-col gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-0.5">
        <span className="text-[9px] text-muted-foreground w-5">From</span>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            apply(e.target.value, to);
          }}
          className="h-5 flex-1 rounded border border-border bg-background px-1 text-[10px] outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
        />
      </div>
      <div className="flex items-center gap-0.5">
        <span className="text-[9px] text-muted-foreground w-5">To</span>
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            apply(from, e.target.value);
          }}
          className="h-5 flex-1 rounded border border-border bg-background px-1 text-[10px] outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
        />
        <button
          type="button"
          onClick={() => {
            header.column.setFilterValue(undefined);
            setFrom("");
            setTo("");
            onClear();
          }}
          className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
          title="Clear filter"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
}

function TextFilterInput({
  header,
  onClear,
}: {
  header: Header<Record<string, unknown>, unknown>;
  onClear: () => void;
}) {
  const filterValue = header.column.getFilterValue() as string | undefined;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div
      className="mt-1 flex items-center gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        type="text"
        value={filterValue ?? ""}
        onChange={(e) => header.column.setFilterValue(e.target.value || undefined)}
        placeholder="Filter…"
        className="h-5 w-full min-w-[60px] rounded border border-border bg-background px-1.5 text-[10px] outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
      />
      <button
        type="button"
        onClick={() => {
          header.column.setFilterValue(undefined);
          onClear();
        }}
        className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
        title="Clear filter"
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </div>
  );
}

function ColumnFilterInput({
  header,
}: {
  header: Header<Record<string, unknown>, unknown>;
}) {
  const [open, setOpen] = useState(false);
  const colType = (header.column.columnDef.meta as Record<string, unknown> | undefined)?.colType as string | undefined;
  const filterType = getColumnFilterType(colType);
  const hasFilter = header.column.getFilterValue() != null;

  if (!header.column.getCanFilter()) return null;

  if (!open && !hasFilter) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="ml-1 rounded p-0.5 text-muted-foreground/40 hover:text-muted-foreground"
        title="Filter column"
      >
        <Filter className="h-3 w-3" />
      </button>
    );
  }

  const handleClear = () => setOpen(false);

  if (filterType === "number") {
    return <NumericFilterInput header={header} onClear={handleClear} />;
  }
  if (filterType === "date") {
    return <DateFilterInput header={header} onClear={handleClear} />;
  }
  return <TextFilterInput header={header} onClear={handleClear} />;
}

// ─── Active Filters Bar ─────────────────────────────────────────

function ActiveFiltersBar({
  table,
  columnDefs,
}: {
  table: ReturnType<typeof useReactTable<Record<string, unknown>>>;
  columnDefs: DataGridColumn[];
}) {
  const filters = table.getState().columnFilters;
  if (filters.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/40 px-3 py-1.5">
      <span className="text-[10px] font-medium text-muted-foreground">Filters:</span>
      {filters.map((f) => {
        const col = table.getColumn(f.id);
        const def = columnDefs.find((d) => d.id === f.id);
        const label = def?.header ?? f.id;
        const colType = (col?.columnDef.meta as Record<string, unknown> | undefined)?.colType as string | undefined;
        const filterType = getColumnFilterType(colType);

        let desc = "";
        if (filterType === "number") {
          const nv = f.value as NumericFilterValue;
          desc = `${OP_LABELS[nv.op] ?? "="} ${nv.value}`;
        } else if (filterType === "date") {
          const dv = f.value as DateFilterValue;
          const parts = [];
          if (dv.from) parts.push(`from ${dv.from}`);
          if (dv.to) parts.push(`to ${dv.to}`);
          desc = parts.join(" ");
        } else {
          desc = `contains "${String(f.value)}"`;
        }

        return (
          <span
            key={f.id}
            className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[10px]"
          >
            <span className="font-medium">{label}</span>
            <span className="text-muted-foreground">{desc}</span>
            <button
              type="button"
              onClick={() => col?.setFilterValue(undefined)}
              className="ml-0.5 rounded-full p-0.5 hover:bg-muted"
              title="Remove filter"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        onClick={() => table.resetColumnFilters()}
        className="text-[10px] text-muted-foreground hover:text-foreground underline"
      >
        Clear all
      </button>
    </div>
  );
}

// ─── Main DataGrid ──────────────────────────────────────────────

export default function DataGrid({
  columns: columnDefs,
  data,
  enableSorting = true,
  enableFiltering = true,
  enableColumnResizing = true,
  showRowNumbers = false,
  maxHeight = "70vh",
  className,
  compact = false,
  stickyHeader = true,
  emptyMessage = "No data found.",
  onRowClick,
  rowClassName,
}: DataGridProps) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const columnResizeMode: ColumnResizeMode = "onChange";
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(Math.floor(entry.contentRect.width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tanstackColumns = useMemo<ColumnDef<Record<string, unknown>>[]>(
    () =>
      columnDefs.map((col) => {
        const filterType = getColumnFilterType(col.type);
        let filterFn: FilterFn<Record<string, unknown>> | "includesString" = "includesString";
        if (filterType === "number") filterFn = numericFilterFn;
        else if (filterType === "date") filterFn = dateFilterFn;

        return {
          id: col.id,
          accessorKey: col.accessorKey ?? col.id,
          header: col.header,
          size: col.size ?? 150,
          minSize: col.minSize ?? 40,
          maxSize: col.maxSize ?? 3000,
          enableSorting: col.enableSorting !== false && enableSorting,
          enableColumnFilter: col.enableColumnFilter !== false && enableFiltering,
          meta: { ...col.meta, colType: col.type },
          cell: (info) => {
            const value = info.getValue();
            if (col.cell) {
              return col.cell(value, info.row.original);
            }
            if (isDateType(col.type)) {
              return formatDateTimeValue(value, col.dateTimeFormat);
            }
            if (value == null) {
              return (
                <span className="italic text-muted-foreground/50">null</span>
              );
            }
            return String(value);
          },
          filterFn,
        };
      }),
    [columnDefs, enableSorting, enableFiltering]
  );

  const table = useReactTable({
    data,
    columns: tanstackColumns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: enableSorting ? getSortedRowModel() : undefined,
    getFilteredRowModel: enableFiltering ? getFilteredRowModel() : undefined,
    columnResizeMode,
    enableColumnResizing,
  });

  const rowNumWidth = showRowNumbers ? 48 : 0;
  const rawColumnTotal = table.getCenterTotalSize();
  const rawTotal = rawColumnTotal + rowNumWidth;

  const scale =
    containerWidth > 0 && containerWidth > rawTotal
      ? containerWidth / rawTotal
      : 1;
  const tableWidth = Math.max(containerWidth, rawTotal);

  const getScaledWidth = useCallback(
    (size: number) => Math.floor(size * scale),
    [scale]
  );

  const handleAutoFit = useCallback(
    (columnId: string) => {
      const col = table.getColumn(columnId);
      if (!col) return;

      const headerText = String(
        columnDefs.find((c) => c.id === columnId)?.header ?? columnId
      );
      let maxLen = headerText.length;

      for (const row of table.getRowModel().rows) {
        const val = row.getValue(columnId);
        const text = val == null ? "null" : String(val);
        if (text.length > maxLen) maxLen = text.length;
      }

      const charWidth = compact ? 7 : 7.5;
      const padding = 48;
      const fitted = Math.max(60, Math.min(maxLen * charWidth + padding, 600));

      col.columnDef.size = fitted;
      col.resetSize();
      table.setColumnSizing((prev) => ({
        ...prev,
        [columnId]: fitted,
      }));
    },
    [table, columnDefs, compact]
  );

  const cellPadding = compact ? "px-2 py-1" : "px-3 py-1.5";
  const textSize = compact ? "text-[11px]" : "text-xs";

  return (
    <div
      ref={containerRef}
      className={cn("overflow-hidden rounded border", className)}
    >
      {enableFiltering && (
        <ActiveFiltersBar table={table} columnDefs={columnDefs} />
      )}
      <div
        className="overflow-auto"
        style={{ maxHeight }}
      >
        <table
          className={cn("border-collapse", textSize)}
          style={{ width: tableWidth, tableLayout: "fixed" }}
        >
          <thead
            className={cn(
              stickyHeader && "sticky top-0 z-10",
              "bg-muted"
            )}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {showRowNumbers && (
                  <th
                    className={cn(
                      "border-b font-medium text-muted-foreground",
                      cellPadding
                    )}
                    style={{ width: getScaledWidth(rowNumWidth) }}
                  >
                    #
                  </th>
                )}
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const w = getScaledWidth(header.getSize());
                  const hasActiveFilter = header.column.getFilterValue() != null;

                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "relative select-none overflow-hidden border-b text-left font-medium",
                        cellPadding,
                        canSort && "cursor-pointer hover:bg-muted/80"
                      )}
                      style={{ width: w }}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                    >
                      <div className="flex items-center gap-1 overflow-hidden">
                        <span className="truncate">
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                        </span>
                        {canSort && (
                          <span className="shrink-0">
                            {sorted === "asc" ? (
                              <ArrowUp className="h-3 w-3 text-primary" />
                            ) : sorted === "desc" ? (
                              <ArrowDown className="h-3 w-3 text-primary" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 text-muted-foreground/30" />
                            )}
                          </span>
                        )}
                        {enableFiltering && (
                          <>
                            <ColumnFilterInput header={header} />
                            {hasActiveFilter && (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                            )}
                          </>
                        )}
                      </div>

                      {enableColumnResizing && (
                        <div
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            handleAutoFit(header.column.id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className={cn(
                            "absolute right-0 top-0 h-full w-[4px] cursor-col-resize select-none touch-none",
                            header.column.getIsResizing()
                              ? "bg-primary"
                              : "bg-transparent hover:bg-primary/50"
                          )}
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={
                    (showRowNumbers ? 1 : 0) + tanstackColumns.length
                  }
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row, rowIdx) => (
                <tr
                  key={row.id}
                  className={cn(
                    "border-b last:border-0 hover:bg-muted/30",
                    onRowClick && "cursor-pointer",
                    rowClassName?.(row.original, rowIdx)
                  )}
                  onClick={
                    onRowClick
                      ? () => onRowClick(row.original, rowIdx)
                      : undefined
                  }
                >
                  {showRowNumbers && (
                    <td
                      className={cn(
                        "tabular-nums text-muted-foreground",
                        cellPadding
                      )}
                      style={{ width: getScaledWidth(rowNumWidth) }}
                    >
                      {rowIdx + 1}
                    </td>
                  )}
                  {row.getVisibleCells().map((cell) => {
                    const w = getScaledWidth(cell.column.getSize());
                    return (
                      <td
                        key={cell.id}
                        className={cn(
                          "overflow-hidden text-ellipsis whitespace-nowrap",
                          cellPadding
                        )}
                        style={{ width: w }}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
