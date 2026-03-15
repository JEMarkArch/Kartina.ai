import { create } from "zustand";

export interface Widget {
  id: string;
  dashboard_id: string;
  owner_id: string;
  widget_type: "chart" | "text" | "filter" | "title" | "image";
  chart_config: Record<string, unknown>;
  text_content: string | null;
  source_query: string | null;
  position: { x: number; y: number; w: number; h: number };
  filter_scope: string | null;
  style_overrides?: Record<string, unknown>;
}

export interface LayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

interface Snapshot {
  widgets: Widget[];
  layout: LayoutItem[];
}

interface CanvasState {
  widgets: Widget[];
  layout: LayoutItem[];
  mode: "builder" | "viewer";
  isDirty: boolean;
  undoStack: Snapshot[];
  redoStack: Snapshot[];
  filterValues: Record<string, unknown>;

  setMode: (mode: "builder" | "viewer") => void;
  setWidgets: (widgets: Widget[]) => void;
  setLayout: (layout: LayoutItem[]) => void;
  addWidget: (widget: Widget) => void;
  removeWidget: (widgetId: string) => void;
  updateWidget: (widgetId: string, updates: Partial<Widget>) => void;
  updateLayout: (layout: LayoutItem[]) => void;
  syncLayoutFromGrid: (layout: LayoutItem[]) => void;
  commitLayoutChange: () => void;
  setFilterValue: (widgetId: string, value: unknown) => void;
  setFilterFromChat: (column: string, operator: string, value: unknown) => void;
  clearFilter: (column: string) => void;
  updateWidgetContent: (widgetId: string, updates: Partial<Pick<Widget, "text_content" | "chart_config" | "style_overrides">>) => void;
  markClean: () => void;
  pushToUndoStack: () => void;
  undo: () => void;
  redo: () => void;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  widgets: [],
  layout: [],
  mode: "builder",
  isDirty: false,
  undoStack: [],
  redoStack: [],
  filterValues: {},

  setMode: (mode) => set({ mode }),

  setWidgets: (widgets) => set({ widgets }),

  setLayout: (layout) => set({ layout }),

  addWidget: (widget) => {
    const state = get();
    set({
      widgets: [...state.widgets, widget],
      layout: [
        ...state.layout,
        {
          i: widget.id,
          x: widget.position?.x ?? 0,
          y: widget.position?.y ?? Infinity,
          w: widget.position?.w ?? 4,
          h: widget.position?.h ?? 3,
          minW: 2,
          minH: 2,
        },
      ],
      isDirty: true,
      redoStack: [],
    });
  },

  removeWidget: (widgetId) => {
    const state = get();
    set({
      widgets: state.widgets.filter((w) => w.id !== widgetId),
      layout: state.layout.filter((l) => l.i !== widgetId),
      isDirty: true,
      redoStack: [],
    });
  },

  updateWidget: (widgetId, updates) => {
    const state = get();
    set({
      widgets: state.widgets.map((w) =>
        w.id === widgetId ? { ...w, ...updates } : w
      ),
      isDirty: true,
      redoStack: [],
    });
  },

  // User-initiated layout change (marks dirty)
  updateLayout: (layout) => set({ layout, isDirty: true }),

  // Grid-initiated sync (does NOT mark dirty) — called from onLayoutChange
  syncLayoutFromGrid: (incoming) => {
    const current = get().layout;

    // Bail out if layout hasn't actually changed (prevents infinite render loop)
    if (current.length === incoming.length) {
      let same = true;
      for (let i = 0; i < current.length; i++) {
        const c = current[i];
        const n = incoming.find((it) => it.i === c.i);
        if (!n || c.x !== n.x || c.y !== n.y || c.w !== n.w || c.h !== n.h) {
          same = false;
          break;
        }
      }
      if (same) return;
    }

    const currentMap = new Map(current.map((l) => [l.i, l]));

    const merged = incoming.map((item) => {
      const existing = currentMap.get(item.i);
      if (!existing) {
        return { ...item, minW: item.minW ?? 2, minH: item.minH ?? 2 };
      }
      return {
        i: item.i,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
        minW: existing.minW ?? 2,
        minH: existing.minH ?? 2,
      };
    });

    set({ layout: merged });
  },

  // Called on drag/resize stop — marks dirty
  commitLayoutChange: () => {
    set({ isDirty: true });
  },

  setFilterValue: (widgetId, value) => {
    const state = get();
    set({ filterValues: { ...state.filterValues, [widgetId]: value } });
  },

  setFilterFromChat: (column, operator, value) => {
    const state = get();
    set({
      filterValues: {
        ...state.filterValues,
        [`__chat__${column}`]: { column, operator, value },
      },
    });
  },

  clearFilter: (column) => {
    const state = get();
    const next = { ...state.filterValues };
    delete next[`__chat__${column}`];
    set({ filterValues: next });
  },

  updateWidgetContent: (widgetId, updates) => {
    const state = get();
    set({
      widgets: state.widgets.map((w) =>
        w.id === widgetId ? { ...w, ...updates } : w
      ),
      isDirty: true,
    });
  },

  markClean: () => set({ isDirty: false }),

  pushToUndoStack: () => {
    const { widgets, layout, undoStack } = get();
    set({
      undoStack: [
        ...undoStack.slice(-29),
        { widgets: structuredClone(widgets), layout: structuredClone(layout) },
      ],
    });
  },

  undo: () => {
    const { undoStack, widgets, layout, redoStack } = get();
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [
        ...redoStack,
        { widgets: structuredClone(widgets), layout: structuredClone(layout) },
      ],
      widgets: prev.widgets,
      layout: prev.layout,
      isDirty: true,
    });
  },

  redo: () => {
    const { redoStack, widgets, layout, undoStack } = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [
        ...undoStack,
        { widgets: structuredClone(widgets), layout: structuredClone(layout) },
      ],
      widgets: next.widgets,
      layout: next.layout,
      isDirty: true,
    });
  },
}));
