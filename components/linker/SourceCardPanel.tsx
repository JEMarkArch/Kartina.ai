"use client";

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileSpreadsheet } from "lucide-react";

interface SchemaMeta {
  name: string;
  original_name: string;
  type: string;
  distinct_count: number;
  min: unknown;
  max: unknown;
  sample_values: unknown[];
}

interface LinkInfo {
  source_a_id: string;
  source_a_column: string;
  source_b_id: string;
  source_b_column: string;
  status: string;
}

interface SourceCardPanelProps {
  dataSource: {
    id: string;
    file_name: string;
    table_name: string;
    schema_meta: SchemaMeta[];
    row_count: number;
    dataset_name?: string;
  };
  links: LinkInfo[];
}

export default function SourceCardPanel({
  dataSource,
  links,
}: SourceCardPanelProps) {
  const columns: SchemaMeta[] = dataSource.schema_meta ?? [];

  function isLinked(colName: string): boolean {
    return links.some(
      (l) =>
        (l.source_a_id === dataSource.id && l.source_a_column === colName) ||
        (l.source_b_id === dataSource.id && l.source_b_column === colName)
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileSpreadsheet className="h-4 w-4" />
          {dataSource.file_name}
        </CardTitle>
        <CardDescription className="text-xs">
          {dataSource.dataset_name && (
            <span className="font-medium">{dataSource.dataset_name} &middot; </span>
          )}
          <span className="font-mono">{dataSource.table_name}</span> &middot;{" "}
          {dataSource.row_count?.toLocaleString() ?? 0} rows
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1">
          {columns.map((col) => {
            const linked = isLinked(col.name);
            return (
              <li
                key={col.name}
                className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                  linked ? "bg-primary/5" : ""
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    linked
                      ? "bg-green-500"
                      : "bg-muted-foreground/30"
                  }`}
                />
                <span className="flex-1 truncate font-mono text-xs">
                  {col.original_name ?? col.name}
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {col.type}
                </Badge>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
