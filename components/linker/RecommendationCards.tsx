"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, AlertTriangle, Check, X } from "lucide-react";

interface JoinCandidate {
  source_a_id: string;
  source_a_column: string;
  source_b_id: string;
  source_b_column: string;
  confidence: number;
  reasoning: string;
  suggested_join_type: string;
  status: "pending" | "accepted" | "rejected";
}

interface DuplicateMeasure {
  columns: Array<{ source_id: string; column_name: string }>;
  recommended_source_of_truth: string;
  reasoning: string;
  risk_level: string;
}

interface DataSource {
  id: string;
  file_name: string;
}

interface RecommendationCardsProps {
  joinCandidates: JoinCandidate[];
  duplicateMeasures: DuplicateMeasure[];
  dataSources: DataSource[];
  onAccept: (index: number) => void;
  onReject: (index: number) => void;
}

function confidenceVariant(c: number): "success" | "warning" | "destructive" {
  if (c >= 0.8) return "success";
  if (c >= 0.5) return "warning";
  return "destructive";
}

function riskVariant(level: string): "success" | "warning" | "destructive" {
  if (level === "low") return "success";
  if (level === "medium") return "warning";
  return "destructive";
}

function sourceName(id: string, dataSources: DataSource[]): string {
  return dataSources.find((ds) => ds.id === id)?.file_name ?? id.slice(0, 8);
}

export default function RecommendationCards({
  joinCandidates,
  duplicateMeasures,
  dataSources,
  onAccept,
  onReject,
}: RecommendationCardsProps) {
  const sorted = [...joinCandidates]
    .map((jc, originalIndex) => ({ ...jc, originalIndex }))
    .sort((a, b) => b.confidence - a.confidence);

  return (
    <div className="space-y-3">
      {sorted.map(({ originalIndex, ...jc }) => (
        <Card
          key={`join-${originalIndex}`}
          className={
            jc.status === "accepted"
              ? "border-green-500/50 bg-green-50/50 dark:bg-green-950/20"
              : jc.status === "rejected"
                ? "border-muted opacity-50"
                : ""
          }
        >
          <CardContent className="flex items-start gap-4 p-4">
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="font-mono font-medium">
                  {sourceName(jc.source_a_id, dataSources)}.
                  {jc.source_a_column}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-mono font-medium">
                  {sourceName(jc.source_b_id, dataSources)}.
                  {jc.source_b_column}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={confidenceVariant(jc.confidence)}>
                  {Math.round(jc.confidence * 100)}%
                </Badge>
                <Badge variant="outline">{jc.suggested_join_type}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{jc.reasoning}</p>
            </div>
            {jc.status === "pending" && (
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-green-600 hover:bg-green-100 hover:text-green-700"
                  onClick={() => onAccept(originalIndex)}
                >
                  <Check className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-red-600 hover:bg-red-100 hover:text-red-700"
                  onClick={() => onReject(originalIndex)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
            {jc.status === "accepted" && (
              <Badge variant="success" className="shrink-0">
                Accepted
              </Badge>
            )}
            {jc.status === "rejected" && (
              <Badge variant="outline" className="shrink-0">
                Rejected
              </Badge>
            )}
          </CardContent>
        </Card>
      ))}

      {duplicateMeasures.length > 0 && (
        <>
          <h3 className="flex items-center gap-1.5 pt-2 text-sm font-medium text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5" />
            Duplicate Measures
          </h3>
          {duplicateMeasures.map((dm, i) => (
            <Card key={`dup-${i}`} className="border-amber-500/50">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Badge variant={riskVariant(dm.risk_level)}>
                    {dm.risk_level} risk
                  </Badge>
                  Duplicate detected
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 px-4 pb-4 pt-0">
                <div className="flex flex-wrap gap-1.5">
                  {dm.columns.map((col, j) => (
                    <Badge key={j} variant="secondary" className="font-mono">
                      {sourceName(col.source_id, dataSources)}.{col.column_name}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Source of truth:{" "}
                  <span className="font-medium">
                    {sourceName(dm.recommended_source_of_truth, dataSources)}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">{dm.reasoning}</p>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
