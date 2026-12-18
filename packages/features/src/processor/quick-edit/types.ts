export type SingleWorkspaceMode =
  | "split"
  | "side_by_side"
  | "crop"
  | "paint"
  | "blur";

export type QuickEditRotation = 0 | 90 | 180 | 270;

export interface QuickEditTransform {
  rotation: QuickEditRotation;
  flipH: boolean;
  flipV: boolean;
}

export interface NormalizedPoint {
  /** Normalized 0..1 coordinate relative to oriented image width */
  x: number;
  /** Normalized 0..1 coordinate relative to oriented image height */
  y: number;
}

export interface NormalizedCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropAspectPreset =
  | "free"
  | "original"
  | "1:1"
  | "4:3"
  | "16:9"
  | "9:16";

export type PaintToolKind =
  | "brush"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "eraser";

export type PaintFillMode = "stroke" | "fill";
export type RedactMode = "blur" | "mosaic" | "solid";
export type RedactGeometry = "rect" | "brush";

export type QuickEditOperation =
  | {
      id: string;
      kind: "brush";
      points: NormalizedPoint[];
      color: string;
      /** Stroke width ratio relative to min(orientedW, orientedH) */
      sizeRatio: number;
      opacity: number;
    }
  | {
      id: string;
      kind: "shape";
      shape: "line" | "arrow" | "rect" | "ellipse";
      start: NormalizedPoint;
      end: NormalizedPoint;
      color: string;
      fillMode: PaintFillMode;
      sizeRatio: number;
      opacity: number;
    }
  | {
      id: string;
      kind: "eraser";
      points: NormalizedPoint[];
      sizeRatio: number;
    }
  | {
      id: string;
      kind: "redact";
      mode: RedactMode;
      geometry: RedactGeometry;
      rect?: NormalizedCropRect;
      points?: NormalizedPoint[];
      intensity: number;
      sizeRatio: number;
      color?: string;
    };

export interface QuickEditSnapshot {
  transform: QuickEditTransform;
  cropRect: NormalizedCropRect | null;
  operations: QuickEditOperation[];
}
