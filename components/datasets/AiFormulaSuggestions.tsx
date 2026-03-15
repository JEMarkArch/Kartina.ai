"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/client";
import { Sparkles, Plus, Loader2 } from "lucide-react";

interface Column {
  name: string;
  type: string;
  source?: string;
}

interface FormulaSuggestion {
  name: string;
  formula: string;
  description: string;
  dataType: string;
}

interface AiFormulaSuggestionsProps {
  datasetId: string;
  columns: Column[];
  onAdd?: (suggestion: FormulaSuggestion) => void;
}

export default function AiFormulaSuggestions({
  datasetId,
  columns,
  onAdd,
}: AiFormulaSuggestionsProps) {
  const [suggestions, setSuggestions] = useState<FormulaSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedNames, setAddedNames] = useState<Set<string>>(new Set());

  const fetchSuggestions = async () => {
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch(
        `/api/datasets/${datasetId}/suggest-formulas`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ columns }),
        }
      );

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to get suggestions");
      }

      const data = await res.json();
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get suggestions");
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = (suggestion: FormulaSuggestion) => {
    setAddedNames((prev) => new Set(prev).add(suggestion.name));
    onAdd?.(suggestion);
  };

  return (
    <div className="space-y-3">
      <Button
        variant="outline"
        size="sm"
        onClick={fetchSuggestions}
        disabled={loading}
      >
        {loading ? (
          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
        ) : (
          <Sparkles className="mr-1 h-3 w-3" />
        )}
        {loading ? "Thinking..." : "Suggest Formulas"}
      </Button>

      {error && (
        <p className="text-sm text-destructive">{error}</p>
      )}

      {suggestions.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {suggestions.map((suggestion) => (
            <Card key={suggestion.name} className="relative">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-sm">{suggestion.name}</CardTitle>
                  <Badge variant="secondary" className="shrink-0 text-xs">
                    {suggestion.dataType}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  {suggestion.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <code className="block rounded bg-muted px-2 py-1 text-xs">
                  {suggestion.formula}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={addedNames.has(suggestion.name)}
                  onClick={() => handleAdd(suggestion)}
                >
                  {addedNames.has(suggestion.name) ? (
                    "Added"
                  ) : (
                    <>
                      <Plus className="mr-1 h-3 w-3" />
                      Add Column
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
