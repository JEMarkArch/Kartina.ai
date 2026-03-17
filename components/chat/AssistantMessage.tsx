"use client";

import { memo, useState, useCallback, useMemo, lazy, Suspense } from "react";
import ChartCard from "./ChartCard";
import TableCard from "./TableCard";
import DataGrid from "@/components/ui/data-grid";
import type { ChartPayload, TablePayload } from "./ChatLayout";
import { ChevronRight, Database, AlertCircle, Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";

const LazyReactMarkdown = lazy(() => import("react-markdown"));
const remarkGfmPromise = import("remark-gfm").then((m) => m.default);
let cachedRemarkGfm: any = null;
remarkGfmPromise.then((v) => { cachedRemarkGfm = v; });

interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  input_json?: string;
}

interface ToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  tool_name: string;
  result: Record<string, unknown>;
}

type Block = ContentBlock | ToolResultBlock;

interface AssistantMessageProps {
  content: Block[] | string;
  onAddToDashboard?: (chart: ChartPayload) => void;
  onAddTableToDashboard?: (table: TablePayload) => void;
}

function CollapsibleSql({
  sql,
  result,
  error,
}: {
  sql: string;
  result?: { columns: string[]; rows: unknown[][] };
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const rowCount = result?.rows?.length ?? 0;
  const hasError = !!error;

  const gridColumns = useMemo(() => {
    if (!result?.columns) return [];
    return result.columns.map((col, idx) => ({
      id: `col_${idx}`,
      header: col,
      accessorKey: col,
      size: Math.max(80, Math.min(220, col.length * 10 + 30)),
    }));
  }, [result?.columns]);

  const gridData = useMemo(() => {
    if (!result?.columns || !result?.rows) return [];
    return result.rows.slice(0, 200).map((row) => {
      const obj: Record<string, unknown> = {};
      result.columns.forEach((col, idx) => {
        obj[col] = row[idx] ?? null;
      });
      return obj;
    });
  }, [result?.columns, result?.rows]);

  return (
    <div className="my-2 overflow-hidden rounded-lg border bg-muted/30">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-muted/60"
      >
        <ChevronRight
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90"
          )}
        />
        <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
          {sql.length > 80 ? sql.slice(0, 80) + "..." : sql}
        </span>
        {hasError ? (
          <span className="flex items-center gap-1 text-destructive">
            <AlertCircle className="h-3 w-3" />
            Error
          </span>
        ) : (
          <span className="shrink-0 text-muted-foreground">
            {rowCount} row{rowCount !== 1 ? "s" : ""}
          </span>
        )}
      </button>

      {open && (
        <div className="border-t">
          <pre className="overflow-x-auto bg-zinc-950 p-3 text-xs text-zinc-100">
            <code>{sql}</code>
          </pre>

          {hasError && (
            <p className="px-3 py-2 text-xs text-destructive">
              Error: {error}
            </p>
          )}

          {gridData.length > 0 && (
            <DataGrid
              columns={gridColumns}
              data={gridData}
              enableSorting
              enableFiltering
              enableColumnResizing
              maxHeight="300px"
              compact
            />
          )}
          {result && result.rows.length > 200 && (
            <p className="px-3 py-1 text-xs text-muted-foreground">
              Showing 200 of {result.rows.length} rows
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const markdownComponents = {
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="mb-2 last:mb-0">{children}</p>
  ),
  strong: ({ children }: { children?: React.ReactNode }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  em: ({ children }: { children?: React.ReactNode }) => (
    <em className="italic">{children}</em>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="mb-2 ml-4 list-disc space-y-0.5 last:mb-0">{children}</ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="mb-2 ml-4 list-decimal space-y-0.5 last:mb-0">{children}</ol>
  ),
  li: ({ children }: { children?: React.ReactNode }) => (
    <li className="pl-0.5">{children}</li>
  ),
  h1: ({ children }: { children?: React.ReactNode }) => (
    <h1 className="mb-2 mt-3 text-lg font-bold first:mt-0">{children}</h1>
  ),
  h2: ({ children }: { children?: React.ReactNode }) => (
    <h2 className="mb-2 mt-3 text-base font-bold first:mt-0">{children}</h2>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <h3 className="mb-1.5 mt-2.5 text-sm font-bold first:mt-0">{children}</h3>
  ),
  code: ({
    className,
    children,
    ...props
  }: {
    className?: string;
    children?: React.ReactNode;
    node?: unknown;
  }) => {
    const isBlock = className?.includes("language-");
    if (isBlock) {
      return (
        <pre className="my-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-100">
          <code {...props}>{children}</code>
        </pre>
      );
    }
    return (
      <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono" {...props}>
        {children}
      </code>
    );
  },
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="my-2 border-l-2 border-primary/30 pl-3 text-muted-foreground">
      {children}
    </blockquote>
  ),
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className="my-2 overflow-x-auto rounded border">
      <table className="w-full text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }: { children?: React.ReactNode }) => (
    <thead className="border-b bg-muted/50">{children}</thead>
  ),
  th: ({ children }: { children?: React.ReactNode }) => (
    <th className="px-3 py-1.5 text-left font-medium">{children}</th>
  ),
  td: ({ children }: { children?: React.ReactNode }) => (
    <td className="border-t px-3 py-1.5">{children}</td>
  ),
  hr: () => <hr className="my-3 border-border" />,
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline hover:text-primary/80">
      {children}
    </a>
  ),
};

function MarkdownText({ text }: { text: string }) {
  const plugins = cachedRemarkGfm ? [cachedRemarkGfm] : [];
  return (
    <div className="prose-chat text-sm leading-relaxed">
      <Suspense fallback={<p className="text-sm leading-relaxed whitespace-pre-wrap">{text}</p>}>
        <LazyReactMarkdown
          remarkPlugins={plugins}
          components={markdownComponents as any}
        >
          {text}
        </LazyReactMarkdown>
      </Suspense>
    </div>
  );
}

function renderBlocks(
  blocks: Block[],
  onAddToDashboard?: (chart: ChartPayload) => void,
  onAddTableToDashboard?: (table: TablePayload) => void
) {
  const elements: React.ReactNode[] = [];
  const toolResults = new Map<string, ToolResultBlock>();

  for (const block of blocks) {
    if (block.type === "tool_result") {
      toolResults.set((block as ToolResultBlock).tool_use_id, block as ToolResultBlock);
    }
  }

  let lastSqlQuery = "";
  for (const block of blocks) {
    if (block.type === "tool_use" && (block as ContentBlock).name === "execute_sql") {
      const cb = block as ContentBlock;
      let input = cb.input;
      if ((!input || Object.keys(input).length === 0) && cb.input_json) {
        try { input = JSON.parse(cb.input_json); } catch { input = {}; }
      }
      if (typeof input?.sql === "string") {
        const result = toolResults.get(cb.id!);
        if (result && !result.result?.error) {
          lastSqlQuery = input.sql;
        }
      }
    }
  }

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];

    if (block.type === "text" && (block as ContentBlock).text) {
      elements.push(
        <MarkdownText key={i} text={(block as ContentBlock).text!} />
      );
    } else if (block.type === "tool_use") {
      const cb = block as ContentBlock;
      let input = cb.input;
      if ((!input || Object.keys(input).length === 0) && cb.input_json) {
        try {
          input = JSON.parse(cb.input_json);
        } catch {
          input = {};
        }
      }

      const result = toolResults.get(cb.id!);

      if (cb.name === "execute_sql") {
        const sql = typeof input?.sql === "string" ? input.sql : "";
        const sqlResult =
          result?.result && !result.result.error
            ? {
                columns: (result.result.columns as string[]) ?? [],
                rows: (result.result.rows as unknown[][]) ?? [],
              }
            : undefined;
        const sqlError =
          typeof result?.result?.error === "string"
            ? result.result.error
            : undefined;

        elements.push(
          <CollapsibleSql
            key={i}
            sql={sql}
            result={sqlResult}
            error={sqlError}
          />
        );
      } else if (cb.name === "render_chart") {
        const chartConfig = result?.result?.chartConfig
          ? (result.result.chartConfig as Record<string, unknown>)
          : (input?.chart_config as Record<string, unknown>) ?? input ?? {};
        const insightSummary =
          typeof result?.result?.insightSummary === "string"
            ? result.result.insightSummary
            : typeof input?.insight_summary === "string"
              ? input.insight_summary
              : "";

        elements.push(
          <div key={i}>
            <ChartCard
              chartConfig={chartConfig}
              insightSummary={insightSummary}
              sourceQuery={lastSqlQuery}
              onAddToDashboard={
                onAddToDashboard
                  ? () =>
                      onAddToDashboard({
                        chartConfig,
                        sourceQuery: lastSqlQuery,
                        insightSummary,
                      })
                  : undefined
              }
            />
          </div>
        );
      } else if (cb.name === "render_table") {
        const tableConfig = result?.result?.tableConfig
          ? (result.result.tableConfig as { columns: string[]; rows: unknown[][]; title?: string })
          : (input?.table_config as { columns: string[]; rows: unknown[][]; title?: string }) ?? { columns: [], rows: [] };
        const insightSummary =
          typeof result?.result?.insightSummary === "string"
            ? result.result.insightSummary
            : typeof input?.insight_summary === "string"
              ? input.insight_summary
              : "";

        elements.push(
          <div key={i}>
            <TableCard
              tableConfig={tableConfig}
              insightSummary={insightSummary}
              sourceQuery={lastSqlQuery}
              onAddToDashboard={
                onAddTableToDashboard
                  ? () =>
                      onAddTableToDashboard({
                        tableConfig,
                        sourceQuery: lastSqlQuery,
                        insightSummary,
                      })
                  : undefined
              }
            />
          </div>
        );
      }
    }
  }

  return elements;
}

export default memo(function AssistantMessage({ content, onAddToDashboard, onAddTableToDashboard }: AssistantMessageProps) {
  const blocks = typeof content === "string" ? [{ type: "text", text: content }] : content;
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    const textParts: string[] = [];
    const arr = Array.isArray(blocks) ? blocks : [{ type: "text", text: String(content) }];
    for (const b of arr as Block[]) {
      if (b.type === "text" && (b as ContentBlock).text) textParts.push((b as ContentBlock).text!);
    }
    if (textParts.length === 0) return;
    navigator.clipboard.writeText(textParts.join("\n\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [blocks, content]);

  return (
    <div className="group/msg flex items-start gap-3 px-4 py-3">
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
        AI
      </div>
      <div className="min-w-0 max-w-[85%] space-y-2">
        {Array.isArray(blocks) ? renderBlocks(blocks as Block[], onAddToDashboard, onAddTableToDashboard) : (
          <MarkdownText text={String(content)} />
        )}
        <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover/msg:opacity-100">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Copy response"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
});
