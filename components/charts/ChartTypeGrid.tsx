"use client";

import { cn } from "@/lib/utils";
import { CHART_TYPES, CHART_CATEGORIES } from "@/lib/charts/registry";

interface ChartTypeGridProps {
  selectedType: string;
  onSelect: (type: string) => void;
}

export default function ChartTypeGrid({
  selectedType,
  onSelect,
}: ChartTypeGridProps) {
  return (
    <div className="space-y-6">
      {CHART_CATEGORIES.map((category) => {
        const typesInCategory = CHART_TYPES.filter(
          (t) => t.category === category
        );
        if (typesInCategory.length === 0) return null;

        return (
          <div key={category}>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {category}
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {typesInCategory.map((chartType) => (
                <button
                  key={chartType.id}
                  type="button"
                  onClick={() => onSelect(chartType.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent",
                    selectedType === chartType.id
                      ? "ring-2 ring-primary border-primary bg-primary/5"
                      : "border-border bg-card"
                  )}
                >
                  <span className="text-lg">{chartType.icon}</span>
                  <span className="truncate font-medium">{chartType.label}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
