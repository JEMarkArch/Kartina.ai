"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface ChartStyle {
  paletteName?: string;
  colors?: string[];
  seriesColors?: string[];
  chart?: {
    backgroundColor?: string;
    style?: { fontFamily?: string; fontSize?: string };
  };
  borderRadius?: number;
  shadow?: boolean;
  [key: string]: unknown;
}

interface StyleEditorProps {
  style: ChartStyle;
  onChange: (style: ChartStyle) => void;
}

const COLOR_PALETTES = [
  { name: "Default", colors: ["#7cb5ec", "#434348", "#90ed7d", "#f7a35c", "#8085e9", "#f15c80"] },
  { name: "Ocean", colors: ["#0077b6", "#00b4d8", "#90e0ef", "#caf0f8", "#023e8a", "#03045e"] },
  { name: "Sunset", colors: ["#ff6b6b", "#feca57", "#ff9ff3", "#54a0ff", "#5f27cd", "#01a3a4"] },
  { name: "Forest", colors: ["#2d6a4f", "#40916c", "#52b788", "#74c69d", "#95d5b2", "#b7e4c7"] },
  { name: "Warm", colors: ["#e63946", "#f1a208", "#f4845f", "#f78c6b", "#f9c74f", "#ffd166"] },
  { name: "Cool", colors: ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51", "#606c38"] },
  { name: "Pastel", colors: ["#cdb4db", "#ffc8dd", "#ffafcc", "#bde0fe", "#a2d2ff", "#d0f4de"] },
  { name: "Bold", colors: ["#e71d36", "#2ec4b6", "#ff9f1c", "#011627", "#fdfffc", "#41ead4"] },
];

const FONT_FAMILIES = [
  "inherit",
  "Inter",
  "Arial",
  "Helvetica",
  "Georgia",
  "Verdana",
  "Courier New",
  "system-ui",
];

export default function StyleEditor({ style, onChange }: StyleEditorProps) {
  const [selectedPalette, setSelectedPalette] = useState<string>(
    style?.paletteName ?? ""
  );
  const seriesColors: string[] = style?.seriesColors ?? [];

  function applyPalette(palette: typeof COLOR_PALETTES[number]) {
    setSelectedPalette(palette.name);
    onChange({
      ...style,
      paletteName: palette.name,
      colors: palette.colors,
      seriesColors: palette.colors,
    });
  }

  function updateSeriesColor(index: number, color: string) {
    const updated = [...seriesColors];
    updated[index] = color;
    onChange({ ...style, seriesColors: updated });
  }

  function addSeriesColor() {
    onChange({
      ...style,
      seriesColors: [...seriesColors, "#7cb5ec"],
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <label className="text-sm font-medium">Color Palette</label>
        <div className="grid grid-cols-2 gap-2">
          {COLOR_PALETTES.map((palette) => (
            <button
              key={palette.name}
              type="button"
              onClick={() => applyPalette(palette)}
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors",
                selectedPalette === palette.name
                  ? "border-primary ring-1 ring-primary"
                  : "border-border hover:bg-accent"
              )}
            >
              <span className="text-xs font-medium">{palette.name}</span>
              <div className="flex gap-0.5">
                {palette.colors.map((c, i) => (
                  <div
                    key={i}
                    className="h-4 flex-1 rounded-sm"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <label className="text-sm font-medium">Series Colors</label>
        <div className="space-y-2">
          {seriesColors.map((color, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-16">
                Series {idx + 1}
              </span>
              <input
                type="color"
                value={color}
                onChange={(e) => updateSeriesColor(idx, e.target.value)}
                className="h-8 w-8 cursor-pointer rounded border border-border"
              />
              <span className="text-xs font-mono text-muted-foreground">
                {color}
              </span>
            </div>
          ))}
          <button
            type="button"
            onClick={addSeriesColor}
            className="text-xs text-primary hover:underline"
          >
            + Add series color
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">Background Color</label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={style?.chart?.backgroundColor ?? "#ffffff"}
            onChange={(e) =>
              onChange({
                ...style,
                chart: { ...style?.chart, backgroundColor: e.target.value },
              })
            }
            className="h-8 w-8 cursor-pointer rounded border border-border"
          />
          <Input
            value={style?.chart?.backgroundColor ?? "transparent"}
            onChange={(e) =>
              onChange({
                ...style,
                chart: { ...style?.chart, backgroundColor: e.target.value },
              })
            }
            className="w-32 font-mono text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">Font Family</label>
        <Select
          value={style?.chart?.style?.fontFamily ?? "inherit"}
          onChange={(e) =>
            onChange({
              ...style,
              chart: {
                ...style?.chart,
                style: { ...style?.chart?.style, fontFamily: e.target.value },
              },
            })
          }
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">
          Font Size: {style?.chart?.style?.fontSize ?? 14}px
        </label>
        <input
          type="range"
          min={8}
          max={24}
          value={parseInt(style?.chart?.style?.fontSize ?? "14") || 14}
          onChange={(e) =>
            onChange({
              ...style,
              chart: {
                ...style?.chart,
                style: {
                  ...style?.chart?.style,
                  fontSize: `${e.target.value}px`,
                },
              },
            })
          }
          className="w-full"
        />
      </div>

      <div className="flex gap-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Border Radius</label>
          <Input
            type="number"
            min={0}
            max={24}
            value={style?.borderRadius ?? 0}
            onChange={(e) =>
              onChange({ ...style, borderRadius: Number(e.target.value) })
            }
            className="w-20"
          />
        </div>
        <div className="flex items-end gap-2 pb-0.5">
          <label className="text-sm font-medium">Shadow</label>
          <button
            type="button"
            onClick={() =>
              onChange({ ...style, shadow: !style?.shadow })
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
              style?.shadow ? "bg-primary" : "bg-muted"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg transition-transform",
                style?.shadow ? "translate-x-5" : "translate-x-0"
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
