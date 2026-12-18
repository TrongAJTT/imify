import { create } from "zustand";
import type {
  CropAspectPreset,
  NormalizedCropRect,
  PaintFillMode,
  PaintToolKind,
  QuickEditOperation,
  QuickEditRotation,
  QuickEditSnapshot,
  QuickEditTransform,
  RedactGeometry,
  RedactMode,
  SingleWorkspaceMode,
} from "./types";

const MAX_UNDO_STEPS = 50;

export const DEFAULT_QUICK_EDIT_TRANSFORM: QuickEditTransform = {
  rotation: 0,
  flipH: false,
  flipV: false,
};

export const DEFAULT_QUICK_EDIT_SNAPSHOT: QuickEditSnapshot = {
  transform: DEFAULT_QUICK_EDIT_TRANSFORM,
  cropRect: null,
  operations: [],
};

function cloneSnapshot(snapshot: QuickEditSnapshot): QuickEditSnapshot {
  return {
    transform: { ...snapshot.transform },
    cropRect: snapshot.cropRect ? { ...snapshot.cropRect } : null,
    operations: snapshot.operations.map((op) => ({
      ...op,
      ...("points" in op && op.points
        ? { points: op.points.map((pt) => ({ ...pt })) }
        : {}),
      ...("rect" in op && op.rect ? { rect: { ...op.rect } } : {}),
      ...("start" in op ? { start: { ...op.start } } : {}),
      ...("end" in op ? { end: { ...op.end } } : {}),
    })) as QuickEditOperation[],
  };
}

export function isDefaultTransform(transform: QuickEditTransform): boolean {
  return (
    transform.rotation === 0 && !transform.flipH && !transform.flipV
  );
}

export function isFullCropRect(cropRect: NormalizedCropRect | null): boolean {
  if (!cropRect) return true;
  return (
    Math.abs(cropRect.x) < 0.001 &&
    Math.abs(cropRect.y) < 0.001 &&
    Math.abs(cropRect.width - 1) < 0.001 &&
    Math.abs(cropRect.height - 1) < 0.001
  );
}

export function hasPaintOperations(snapshot: QuickEditSnapshot): boolean {
  return snapshot.operations.some((op) => op.kind !== "redact");
}

export function hasRedactOperations(snapshot: QuickEditSnapshot): boolean {
  return snapshot.operations.some((op) => op.kind === "redact");
}

export function hasCropOrTransformEdits(snapshot: QuickEditSnapshot): boolean {
  return (
    !isDefaultTransform(snapshot.transform) || !isFullCropRect(snapshot.cropRect)
  );
}

export function hasAnyQuickEdits(snapshot: QuickEditSnapshot): boolean {
  return (
    hasCropOrTransformEdits(snapshot) || snapshot.operations.length > 0
  );
}

export function getOrientedDimensions(
  sourceWidth: number,
  sourceHeight: number,
  rotation: QuickEditRotation,
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: 0, height: 0 };
  }
  if (rotation === 90 || rotation === 270) {
    return { width: sourceHeight, height: sourceWidth };
  }
  return { width: sourceWidth, height: sourceHeight };
}

export function getCroppedPixelRect(
  orientedWidth: number,
  orientedHeight: number,
  cropRect: NormalizedCropRect | null,
): { x: number; y: number; width: number; height: number } {
  if (orientedWidth <= 0 || orientedHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  if (isFullCropRect(cropRect) || !cropRect) {
    return { x: 0, y: 0, width: orientedWidth, height: orientedHeight };
  }
  const x = Math.max(0, Math.min(orientedWidth - 1, Math.round(cropRect.x * orientedWidth)));
  const y = Math.max(0, Math.min(orientedHeight - 1, Math.round(cropRect.y * orientedHeight)));
  const width = Math.max(
    1,
    Math.min(orientedWidth - x, Math.round(cropRect.width * orientedWidth)),
  );
  const height = Math.max(
    1,
    Math.min(orientedHeight - y, Math.round(cropRect.height * orientedHeight)),
  );
  return { x, y, width, height };
}

export interface SingleQuickEditState {
  workspaceMode: SingleWorkspaceMode;
  lastCompareMode: "split" | "side_by_side";
  present: QuickEditSnapshot;
  past: QuickEditSnapshot[];
  future: QuickEditSnapshot[];

  // Tool preferences (ephemeral session)
  cropAspectPreset: CropAspectPreset;
  paintTool: PaintToolKind;
  paintColor: string;
  paintFillMode: PaintFillMode;
  paintSizePx: number;
  paintOpacity: number;
  redactMode: RedactMode;
  redactGeometry: RedactGeometry;
  redactIntensity: number;
  redactBrushSizePx: number;
  redactSolidColor: string;

  setWorkspaceMode: (mode: SingleWorkspaceMode) => void;
  exitEditToCompare: () => void;
  setCropAspectPreset: (preset: CropAspectPreset) => void;
  setPaintTool: (tool: PaintToolKind) => void;
  setPaintColor: (color: string) => void;
  setPaintFillMode: (mode: PaintFillMode) => void;
  setPaintSizePx: (size: number) => void;
  setPaintOpacity: (opacity: number) => void;
  setRedactMode: (mode: RedactMode) => void;
  setRedactGeometry: (geometry: RedactGeometry) => void;
  setRedactIntensity: (intensity: number) => void;
  setRedactBrushSizePx: (size: number) => void;
  setRedactSolidColor: (color: string) => void;

  commitCropRect: (cropRect: NormalizedCropRect | null) => void;
  rotateBy: (deltaDeg: -90 | 90) => void;
  toggleFlipH: () => void;
  toggleFlipV: () => void;
  resetCropAndTransform: () => void;
  pushOperation: (op: QuickEditOperation) => void;
  clearPaint: () => void;
  clearRedacts: () => void;
  undo: () => void;
  redo: () => void;
  resetAll: () => void;
}

function pushHistory(
  state: SingleQuickEditState,
  nextPresent: QuickEditSnapshot,
): Pick<SingleQuickEditState, "present" | "past" | "future"> {
  const nextPast = [...state.past, cloneSnapshot(state.present)].slice(
    -MAX_UNDO_STEPS,
  );
  return {
    present: nextPresent,
    past: nextPast,
    future: [],
  };
}

export const useSingleQuickEditStore = create<SingleQuickEditState>((set) => ({
  workspaceMode: "split",
  lastCompareMode: "split",
  present: cloneSnapshot(DEFAULT_QUICK_EDIT_SNAPSHOT),
  past: [],
  future: [],

  cropAspectPreset: "free",
  paintTool: "brush",
  paintColor: "#ef4444",
  paintFillMode: "stroke",
  paintSizePx: 14,
  paintOpacity: 100,
  redactMode: "blur",
  redactGeometry: "rect",
  redactIntensity: 60,
  redactBrushSizePx: 36,
  redactSolidColor: "#0f172a",

  setWorkspaceMode: (mode) =>
    set((state) => ({
      workspaceMode: mode,
      lastCompareMode:
        mode === "split" || mode === "side_by_side"
          ? mode
          : state.lastCompareMode,
    })),

  exitEditToCompare: () =>
    set((state) => ({
      workspaceMode: state.lastCompareMode,
    })),

  setCropAspectPreset: (cropAspectPreset) => set({ cropAspectPreset }),
  setPaintTool: (paintTool) => set({ paintTool }),
  setPaintColor: (paintColor) => set({ paintColor }),
  setPaintFillMode: (paintFillMode) => set({ paintFillMode }),
  setPaintSizePx: (paintSizePx) => set({ paintSizePx }),
  setPaintOpacity: (paintOpacity) => set({ paintOpacity }),
  setRedactMode: (redactMode) => set({ redactMode }),
  setRedactGeometry: (redactGeometry) => set({ redactGeometry }),
  setRedactIntensity: (redactIntensity) => set({ redactIntensity }),
  setRedactBrushSizePx: (redactBrushSizePx) => set({ redactBrushSizePx }),
  setRedactSolidColor: (redactSolidColor) => set({ redactSolidColor }),

  commitCropRect: (cropRect) =>
    set((state) => {
      const normalized = isFullCropRect(cropRect) ? null : cropRect;
      const next = cloneSnapshot(state.present);
      next.cropRect = normalized ? { ...normalized } : null;
      return pushHistory(state, next);
    }),

  rotateBy: (deltaDeg) =>
    set((state) => {
      const next = cloneSnapshot(state.present);
      const raw = (next.transform.rotation + deltaDeg + 360) % 360;
      next.transform.rotation = raw as QuickEditRotation;
      // Reset crop when orientation flips so aspect/bounds remain intuitive
      next.cropRect = null;
      return pushHistory(state, next);
    }),

  toggleFlipH: () =>
    set((state) => {
      const next = cloneSnapshot(state.present);
      next.transform.flipH = !next.transform.flipH;
      return pushHistory(state, next);
    }),

  toggleFlipV: () =>
    set((state) => {
      const next = cloneSnapshot(state.present);
      next.transform.flipV = !next.transform.flipV;
      return pushHistory(state, next);
    }),

  resetCropAndTransform: () =>
    set((state) => {
      if (!hasCropOrTransformEdits(state.present)) return state;
      const next = cloneSnapshot(state.present);
      next.transform = { ...DEFAULT_QUICK_EDIT_TRANSFORM };
      next.cropRect = null;
      return pushHistory(state, next);
    }),

  pushOperation: (op) =>
    set((state) => {
      const next = cloneSnapshot(state.present);
      next.operations.push(op);
      return pushHistory(state, next);
    }),

  clearPaint: () =>
    set((state) => {
      if (!hasPaintOperations(state.present)) return state;
      const next = cloneSnapshot(state.present);
      next.operations = next.operations.filter((op) => op.kind === "redact");
      return pushHistory(state, next);
    }),

  clearRedacts: () =>
    set((state) => {
      if (!hasRedactOperations(state.present)) return state;
      const next = cloneSnapshot(state.present);
      next.operations = next.operations.filter((op) => op.kind !== "redact");
      return pushHistory(state, next);
    }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1]!;
      return {
        present: cloneSnapshot(previous),
        past: state.past.slice(0, -1),
        future: [cloneSnapshot(state.present), ...state.future].slice(
          0,
          MAX_UNDO_STEPS,
        ),
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0]!;
      return {
        present: cloneSnapshot(next),
        past: [...state.past, cloneSnapshot(state.present)].slice(
          -MAX_UNDO_STEPS,
        ),
        future: state.future.slice(1),
      };
    }),

  resetAll: () =>
    set((state) => ({
      workspaceMode:
        state.workspaceMode === "side_by_side" ? "side_by_side" : "split",
      present: cloneSnapshot(DEFAULT_QUICK_EDIT_SNAPSHOT),
      past: [],
      future: [],
    })),
}));
