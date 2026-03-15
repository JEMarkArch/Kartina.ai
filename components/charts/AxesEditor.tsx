"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface AxisConfig {
  title?: { text?: string };
  min?: number;
  max?: number;
  tickInterval?: number;
  labels?: { rotation?: number };
  type?: string;
  categories?: string[];
  [key: string]: unknown;
}

interface AxesConfig {
  xAxis: AxisConfig;
  yAxis: AxisConfig;
  dualYAxis: boolean;
}

interface AxesEditorProps {
  axes: AxesConfig;
  onChange: (axes: AxesConfig) => void;
}

export default function AxesEditor({ axes, onChange }: AxesEditorProps) {
  function updateXAxis(key: string, value: unknown) {
    onChange({ ...axes, xAxis: { ...axes.xAxis, [key]: value } });
  }

  function updateYAxis(key: string, value: unknown) {
    onChange({ ...axes, yAxis: { ...axes.yAxis, [key]: value } });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-sm font-semibold">X-Axis</h3>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Title
          </label>
          <Input
            value={axes.xAxis?.title?.text ?? ""}
            onChange={(e) =>
              updateXAxis("title", { ...axes.xAxis?.title, text: e.target.value })
            }
            placeholder="X-axis title"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Min
            </label>
            <Input
              type="number"
              value={axes.xAxis?.min ?? ""}
              onChange={(e) =>
                updateXAxis(
                  "min",
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Auto"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Max
            </label>
            <Input
              type="number"
              value={axes.xAxis?.max ?? ""}
              onChange={(e) =>
                updateXAxis(
                  "max",
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Auto"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Tick Interval
          </label>
          <Input
            type="number"
            value={axes.xAxis?.tickInterval ?? ""}
            onChange={(e) =>
              updateXAxis(
                "tickInterval",
                e.target.value ? Number(e.target.value) : undefined
              )
            }
            placeholder="Auto"
          />
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Label Rotation: {axes.xAxis?.labels?.rotation ?? 0}°
          </label>
          <input
            type="range"
            min={-90}
            max={90}
            value={axes.xAxis?.labels?.rotation ?? 0}
            onChange={(e) =>
              updateXAxis("labels", {
                ...axes.xAxis?.labels,
                rotation: Number(e.target.value),
              })
            }
            className="w-full"
          />
        </div>
      </div>

      <div className="h-px bg-border" />

      <div className="space-y-4">
        <h3 className="text-sm font-semibold">Y-Axis</h3>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Title
          </label>
          <Input
            value={axes.yAxis?.title?.text ?? ""}
            onChange={(e) =>
              updateYAxis("title", { ...axes.yAxis?.title, text: e.target.value })
            }
            placeholder="Y-axis title"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Min
            </label>
            <Input
              type="number"
              value={axes.yAxis?.min ?? ""}
              onChange={(e) =>
                updateYAxis(
                  "min",
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Auto"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Max
            </label>
            <Input
              type="number"
              value={axes.yAxis?.max ?? ""}
              onChange={(e) =>
                updateYAxis(
                  "max",
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Auto"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Tick Interval
          </label>
          <Input
            type="number"
            value={axes.yAxis?.tickInterval ?? ""}
            onChange={(e) =>
              updateYAxis(
                "tickInterval",
                e.target.value ? Number(e.target.value) : undefined
              )
            }
            placeholder="Auto"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-muted-foreground">
            Logarithmic Scale
          </label>
          <button
            type="button"
            onClick={() =>
              updateYAxis(
                "type",
                axes.yAxis?.type === "logarithmic" ? "linear" : "logarithmic"
              )
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
              axes.yAxis?.type === "logarithmic" ? "bg-primary" : "bg-muted"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg transition-transform",
                axes.yAxis?.type === "logarithmic"
                  ? "translate-x-5"
                  : "translate-x-0"
              )}
            />
          </button>
        </div>
      </div>

      <div className="h-px bg-border" />

      <div className="flex items-center gap-3">
        <label className="text-sm font-medium">Dual Y-Axis</label>
        <button
          type="button"
          onClick={() => onChange({ ...axes, dualYAxis: !axes.dualYAxis })}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
            axes.dualYAxis ? "bg-primary" : "bg-muted"
          )}
        >
          <span
            className={cn(
              "pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg transition-transform",
              axes.dualYAxis ? "translate-x-5" : "translate-x-0"
            )}
          />
        </button>
      </div>
    </div>
  );
}
