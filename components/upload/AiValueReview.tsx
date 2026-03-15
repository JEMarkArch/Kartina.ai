"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Check, X, CheckCircle2 } from "lucide-react";

interface ValidValue {
  value: string;
  occurrence_count: number;
  confidence: number;
}

interface SuspectValue {
  value: string;
  occurrence_count: number;
  likely_correct_form: string;
  reasoning: string;
}

interface AiValueReviewProps {
  validValues: ValidValue[];
  suspectValues: SuspectValue[];
  onAccept: (values: string[]) => void;
}

export function AiValueReview({
  validValues,
  suspectValues,
  onAccept,
}: AiValueReviewProps) {
  const [selectedValid, setSelectedValid] = useState<Set<string>>(
    () => new Set(validValues.map((v) => v.value))
  );
  const [acceptedSuspects, setAcceptedSuspects] = useState<Set<string>>(
    new Set()
  );

  const toggleValid = useCallback((value: string) => {
    setSelectedValid((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }, []);

  const selectAllValid = () => {
    setSelectedValid(new Set(validValues.map((v) => v.value)));
  };

  const deselectAll = () => {
    setSelectedValid(new Set());
    setAcceptedSuspects(new Set());
  };

  const acceptSuspect = (value: string) => {
    setAcceptedSuspects((prev) => new Set([...prev, value]));
  };

  const rejectSuspect = (value: string) => {
    setAcceptedSuspects((prev) => {
      const next = new Set(prev);
      next.delete(value);
      return next;
    });
  };

  const handleConfirm = () => {
    const all = [...selectedValid, ...acceptedSuspects];
    onAccept(all);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">AI Value Review</h4>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={selectAllValid}>
            Select All Valid
          </Button>
          <Button variant="ghost" size="sm" onClick={deselectAll}>
            Deselect All
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">
          Valid Values ({validValues.length})
        </p>
        <div className="flex flex-wrap gap-1.5">
          {validValues.map((v) => (
            <button
              key={v.value}
              type="button"
              onClick={() => toggleValid(v.value)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                selectedValid.has(v.value)
                  ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100"
                  : "bg-secondary text-secondary-foreground opacity-60"
              }`}
            >
              {selectedValid.has(v.value) && (
                <CheckCircle2 className="h-3 w-3" />
              )}
              {v.value}
              <span className="opacity-60">({v.occurrence_count})</span>
            </button>
          ))}
        </div>
      </div>

      {suspectValues.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Suspect Values ({suspectValues.length})
          </p>
          <div className="space-y-2">
            {suspectValues.map((sv) => (
              <Card
                key={sv.value}
                className="border-amber-200 dark:border-amber-800"
              >
                <CardContent className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="warning">{sv.value}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {sv.occurrence_count} occurrences
                      </span>
                    </div>
                    {sv.likely_correct_form && (
                      <p className="text-xs">
                        Suggestion:{" "}
                        <span className="font-medium">
                          {sv.likely_correct_form}
                        </span>
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {sv.reasoning}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {acceptedSuspects.has(sv.value) ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => rejectSuspect(sv.value)}
                        className="text-destructive"
                      >
                        <X className="h-3 w-3" />
                        Undo
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => acceptSuspect(sv.value)}
                        >
                          <Check className="h-3 w-3" />
                          Accept
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => rejectSuspect(sv.value)}
                          className="text-destructive"
                        >
                          <X className="h-3 w-3" />
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Button onClick={handleConfirm} className="w-full">
        Confirm {selectedValid.size + acceptedSuspects.size} Values
      </Button>
    </div>
  );
}
