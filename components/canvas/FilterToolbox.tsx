"use client";

import { useState } from "react";
import {
  ChevronRight,
  ChevronLeft,
  ListFilter,
  CalendarRange,
  SlidersHorizontal,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";

const FILTER_TYPES = [
  {
    type: "dropdown",
    label: "Dropdown",
    description: "Select from distinct column values",
    icon: ListFilter,
  },
  {
    type: "date_range",
    label: "Date Range",
    description: "Pick a from/to date range",
    icon: CalendarRange,
  },
  {
    type: "numeric_range",
    label: "Numeric Range",
    description: "Set min/max numeric bounds",
    icon: SlidersHorizontal,
  },
  {
    type: "text_search",
    label: "Text Search",
    description: "Free-text search filter",
    icon: Search,
  },
] as const;

interface FilterToolboxProps {
  onAddFilter: (filterType: string) => void;
}

export default function FilterToolbox({ onAddFilter }: FilterToolboxProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      className={cn(
        "fixed right-0 top-14 z-20 flex h-[calc(100vh-3.5rem)] flex-col border-l border-border bg-background transition-all",
        collapsed ? "w-10" : "w-64"
      )}
    >
      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        className="flex h-10 items-center justify-center border-b border-border text-muted-foreground hover:text-foreground"
      >
        {collapsed ? (
          <ChevronLeft className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
      </button>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto p-3">
          <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Filter Widgets
          </h3>
          <div className="space-y-2">
            {FILTER_TYPES.map((filter) => {
              const Icon = filter.icon;
              return (
                <button
                  key={filter.type}
                  type="button"
                  onClick={() => onAddFilter(filter.type)}
                  className="flex w-full items-start gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-accent"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/filter-type",
                      filter.type
                    );
                  }}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{filter.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {filter.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
