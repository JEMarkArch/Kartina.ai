"use client";

import { useState } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Play, Pencil, Trash2, LayoutDashboard, Clock } from "lucide-react";

interface SavedQuery {
  id: string;
  name: string;
  description?: string;
  sql_text: string;
  dataset_id?: string;
  tags?: string[];
  usage_count?: number;
  last_used_at?: string;
  datasets?: { name: string };
}

interface QueryCardProps {
  query: SavedQuery;
  onRun?: (query: SavedQuery) => void;
  onEdit?: (query: SavedQuery) => void;
  onDelete?: (query: SavedQuery) => void;
  onUseInWidget?: (query: SavedQuery) => void;
}

export default function QueryCard({
  query,
  onRun,
  onEdit,
  onDelete,
  onUseInWidget,
}: QueryCardProps) {
  const [deleting, setDeleting] = useState(false);

  const sqlPreview = query.sql_text
    .split("\n")
    .slice(0, 2)
    .join("\n");

  const lastUsed = query.last_used_at
    ? new Date(query.last_used_at).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : "Never";

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete?.(query);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="group relative transition-shadow hover:shadow-md">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-sm">{query.name}</CardTitle>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Play className="h-3 w-3" />
            {query.usage_count || 0}
          </div>
        </div>
        {query.description && (
          <CardDescription className="line-clamp-2 text-xs">
            {query.description}
          </CardDescription>
        )}
      </CardHeader>

      <CardContent className="space-y-2">
        <pre className="line-clamp-2 rounded bg-muted px-2 py-1 font-mono text-xs">
          {sqlPreview}
        </pre>

        <div className="flex items-center justify-between">
          <div className="flex flex-wrap gap-1">
            {(query.tags || []).slice(0, 3).map((tag) => (
              <Badge key={tag} variant="secondary" className="text-xs">
                {tag}
              </Badge>
            ))}
          </div>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {lastUsed}
          </span>
        </div>

        {query.datasets?.name && (
          <p className="text-xs text-muted-foreground">{query.datasets.name}</p>
        )}

        <div className="flex gap-1 pt-1 opacity-0 transition-opacity group-hover:opacity-100">
          {onRun && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => onRun(query)}
            >
              <Play className="mr-1 h-3 w-3" />
              Run
            </Button>
          )}
          {onEdit && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => onEdit(query)}
            >
              <Pencil className="h-3 w-3" />
            </Button>
          )}
          {onUseInWidget && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => onUseInWidget(query)}
            >
              <LayoutDashboard className="h-3 w-3" />
            </Button>
          )}
          {onDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-destructive hover:text-destructive"
              disabled={deleting}
              onClick={handleDelete}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
