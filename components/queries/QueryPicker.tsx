"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { Code, ChevronDown, Search, Loader2 } from "lucide-react";

interface SavedQuery {
  id: string;
  name: string;
  sql_text: string;
  description?: string;
  tags?: string[];
}

interface QueryPickerProps {
  datasetId: string;
  onSelect: (query: SavedQuery) => void;
}

export default function QueryPicker({ datasetId, onSelect }: QueryPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [queries, setQueries] = useState<SavedQuery[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const fetchQueries = async () => {
      setLoading(true);
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        const params = new URLSearchParams({ datasetId });
        const res = await fetch(`/api/queries?${params}`, {
          headers: {
            Authorization: `Bearer ${session?.access_token}`,
          },
        });

        if (res.ok) {
          const data = await res.json();
          setQueries(data.queries || []);
        }
      } catch {
        setQueries([]);
      } finally {
        setLoading(false);
      }
    };

    fetchQueries();
  }, [open, datasetId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = queries.filter(
    (q) =>
      q.name.toLowerCase().includes(search.toLowerCase()) ||
      q.sql_text.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(!open)}
        className="gap-1"
      >
        <Code className="h-3 w-3" />
        Saved Queries
        <ChevronDown className="h-3 w-3" />
      </Button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 w-80 rounded-md border bg-popover p-2 shadow-lg">
          <div className="relative mb-2">
            <Search className="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search queries..."
              className="h-8 pl-7 text-xs"
              autoFocus
            />
          </div>

          <div className="max-h-60 overflow-y-auto">
            {loading && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">
                {search ? "No matching queries" : "No saved queries for this dataset"}
              </p>
            )}

            {!loading &&
              filtered.map((q) => (
                <button
                  key={q.id}
                  className="w-full rounded px-2 py-1.5 text-left transition-colors hover:bg-accent"
                  onClick={() => {
                    onSelect(q);
                    setOpen(false);
                  }}
                >
                  <p className="text-sm font-medium">{q.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {q.sql_text.split("\n")[0]}
                  </p>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
