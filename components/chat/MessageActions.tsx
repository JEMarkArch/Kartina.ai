"use client";

import { Button } from "@/components/ui/button";
import {
  Pencil,
  Copy,
  Code,
  BarChart3,
  Bookmark,
  LayoutDashboard,
} from "lucide-react";

interface MessageActionsProps {
  message: {
    id: string;
    role: "user" | "assistant";
    content: string;
    toolCalls?: Array<{ name: string; input: Record<string, unknown> }>;
  };
  onRegenerate?: () => void;
  onEdit?: () => void;
  onCopyText?: () => void;
  onCopySQL?: () => void;
  onCopyChartConfig?: () => void;
  onSaveQuery?: () => void;
  onAddToDashboard?: () => void;
}

export default function MessageActions({
  message,
  onEdit,
  onCopyText,
  onCopySQL,
  onCopyChartConfig,
  onSaveQuery,
  onAddToDashboard,
}: MessageActionsProps) {
  const hasSqlTool = message.toolCalls?.some((t) => t.name === "execute_sql");
  const hasChartTool = message.toolCalls?.some((t) => t.name === "render_chart");

  if (message.role === "user") {
    return (
      <div className="absolute -right-1 -top-8 hidden rounded-md border bg-popover p-0.5 shadow-sm group-hover:flex">
        {onEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={onEdit}
            title="Edit message"
          >
            <Pencil className="h-3 w-3" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="absolute -right-1 -top-8 hidden items-center gap-0.5 rounded-md border bg-popover p-0.5 shadow-sm group-hover:flex">
      {onCopyText && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onCopyText}
          title="Copy text"
        >
          <Copy className="h-3 w-3" />
        </Button>
      )}
      {hasSqlTool && onCopySQL && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onCopySQL}
          title="Copy SQL"
        >
          <Code className="h-3 w-3" />
        </Button>
      )}
      {hasChartTool && onCopyChartConfig && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onCopyChartConfig}
          title="Copy chart config"
        >
          <BarChart3 className="h-3 w-3" />
        </Button>
      )}
      {hasSqlTool && onSaveQuery && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onSaveQuery}
          title="Save query"
        >
          <Bookmark className="h-3 w-3" />
        </Button>
      )}
      {onAddToDashboard && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onAddToDashboard}
          title="Add to dashboard"
        >
          <LayoutDashboard className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}
