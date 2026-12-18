"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@imify/ui";
import { useTranslation } from "@imify/i18n";
import { CanvasViewportShell } from "../../shared/canvas-viewport-shell";
import {
  getCroppedPixelRect,
  getOrientedDimensions,
  hasAnyQuickEdits,
  hasCropOrTransformEdits,
  hasPaintOperations,
  hasRedactOperations,
  useSingleQuickEditStore,
} from "./quick-edit-store";
import {
  drawOrientedImage,
  renderOrientedComposite,
} from "./render-quick-edits";
import type {
  CropAspectPreset,
  NormalizedCropRect,
  NormalizedPoint,
  QuickEditOperation,
} from "./types";

interface QuickEditCanvasProps {
  sourceImageData: ImageData | null;
  zoom: number;
  panX: number;
  panY: number;
  onZoomChange: (zoom: number) => void;
  onPanChange: (x: number, y: number) => void;
  className?: string;
}

type CropHandle =
  | "move"
  | "nw"
  | "n"
  | "ne"
  | "e"
  | "se"
  | "s"
  | "sw"
  | "w";

const MIN_CROP_SIZE = 0.02;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function resolveAspectRatioValue(
  preset: CropAspectPreset,
  orientedWidth: number,
  orientedHeight: number,
): number | null {
  switch (preset) {
    case "free":
      return null;
    case "original":
      return orientedWidth > 0 && orientedHeight > 0
        ? orientedWidth / orientedHeight
        : null;
    case "1:1":
      return 1;
    case "4:3":
      return 4 / 3;
    case "16:9":
      return 16 / 9;
    case "9:16":
      return 9 / 16;
    default:
      return null;
  }
}

function fitAspectRect(
  rect: NormalizedCropRect,
  targetRatio: number,
  orientedWidth: number,
  orientedHeight: number,
): NormalizedCropRect {
  if (orientedWidth <= 0 || orientedHeight <= 0) return rect;
  const imgRatio = orientedWidth / orientedHeight;
  // In normalized coordinates, width/height = targetRatio / imgRatio
  const normRatio = targetRatio / imgRatio;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;

  let w = rect.width;
  let h = w / normRatio;
  if (h > 1) {
    h = 1;
    w = h * normRatio;
  }
  if (w > 1) {
    w = 1;
    h = w / normRatio;
  }
  const x = Math.max(0, Math.min(1 - w, cx - w / 2));
  const y = Math.max(0, Math.min(1 - h, cy - h / 2));
  return { x, y, width: w, height: h };
}

function createOpId(): string {
  return `qe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function QuickEditCanvas({
  sourceImageData,
  zoom,
  panX,
  panY,
  onZoomChange,
  onPanChange,
  className = "",
}: QuickEditCanvasProps) {
  const { t } = useTranslation("processor");
  const [containerHeight, setContainerHeight] = useState(480);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [draftOp, setDraftOp] = useState<QuickEditOperation | null>(null);
  const [draftCrop, setDraftCrop] = useState<NormalizedCropRect | null>(null);
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);

  const workspaceMode = useSingleQuickEditStore((s) => s.workspaceMode);
  const present = useSingleQuickEditStore((s) => s.present);
  const past = useSingleQuickEditStore((s) => s.past);
  const future = useSingleQuickEditStore((s) => s.future);
  const cropAspectPreset = useSingleQuickEditStore((s) => s.cropAspectPreset);
  const paintTool = useSingleQuickEditStore((s) => s.paintTool);
  const paintColor = useSingleQuickEditStore((s) => s.paintColor);
  const paintFillMode = useSingleQuickEditStore((s) => s.paintFillMode);
  const paintSizePx = useSingleQuickEditStore((s) => s.paintSizePx);
  const paintOpacity = useSingleQuickEditStore((s) => s.paintOpacity);
  const redactMode = useSingleQuickEditStore((s) => s.redactMode);
  const redactGeometry = useSingleQuickEditStore((s) => s.redactGeometry);
  const redactIntensity = useSingleQuickEditStore((s) => s.redactIntensity);
  const redactBrushSizePx = useSingleQuickEditStore(
    (s) => s.redactBrushSizePx,
  );
  const redactSolidColor = useSingleQuickEditStore((s) => s.redactSolidColor);

  const commitCropRect = useSingleQuickEditStore((s) => s.commitCropRect);
  const pushOperation = useSingleQuickEditStore((s) => s.pushOperation);
  const clearPaint = useSingleQuickEditStore((s) => s.clearPaint);
  const clearRedacts = useSingleQuickEditStore((s) => s.clearRedacts);
  const resetCropAndTransform = useSingleQuickEditStore(
    (s) => s.resetCropAndTransform,
  );
  const undo = useSingleQuickEditStore((s) => s.undo);
  const redo = useSingleQuickEditStore((s) => s.redo);
  const resetAll = useSingleQuickEditStore((s) => s.resetAll);
  const exitEditToCompare = useSingleQuickEditStore((s) => s.exitEditToCompare);

  const stageRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const orientedBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const cropDragRef = useRef<{
    handle: CropHandle;
    startPt: NormalizedPoint;
    startRect: NormalizedCropRect;
    activeRect: NormalizedCropRect;
  } | null>(null);

  const activeDrawRef = useRef<QuickEditOperation | null>(null);
  const redactBoxStartRef = useRef<NormalizedPoint | null>(null);

  const sourceWidth = sourceImageData?.width ?? 0;
  const sourceHeight = sourceImageData?.height ?? 0;
  const { width: orientedW, height: orientedH } = useMemo(
    () =>
      getOrientedDimensions(
        sourceWidth,
        sourceHeight,
        present.transform.rotation,
      ),
    [sourceWidth, sourceHeight, present.transform.rotation],
  );

  // Sync draft crop when store changes or aspect preset changes
  const activeCropRect = useMemo<NormalizedCropRect>(
    () => draftCrop ?? present.cropRect ?? { x: 0, y: 0, width: 1, height: 1 },
    [draftCrop, present.cropRect],
  );

  useEffect(() => {
    setDraftCrop(null);
  }, [present.cropRect, present.transform.rotation]);

  useEffect(() => {
    if (workspaceMode !== "crop" || orientedW <= 0 || orientedH <= 0) return;
    const targetRatio = resolveAspectRatioValue(
      cropAspectPreset,
      orientedW,
      orientedH,
    );
    if (!targetRatio) return;
    const base = present.cropRect ?? { x: 0, y: 0, width: 1, height: 1 };
    const fitted = fitAspectRect(base, targetRatio, orientedW, orientedH);
    const prev = present.cropRect ?? { x: 0, y: 0, width: 1, height: 1 };
    if (
      Math.abs(fitted.width - prev.width) > 0.002 ||
      Math.abs(fitted.height - prev.height) > 0.002
    ) {
      commitCropRect(fitted);
    }
  }, [
    cropAspectPreset,
    orientedH,
    orientedW,
    workspaceMode,
    commitCropRect,
    present.cropRect,
  ]);

  // Build oriented base canvas when source or transform changes
  useEffect(() => {
    if (!sourceImageData || orientedW <= 0 || orientedH <= 0) {
      orientedBaseCanvasRef.current = null;
      return;
    }

    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = sourceImageData.width;
    srcCanvas.height = sourceImageData.height;
    const srcCtx = srcCanvas.getContext("2d");
    if (!srcCtx) return;
    srcCtx.putImageData(sourceImageData, 0, 0);

    const orientedCanvas =
      orientedBaseCanvasRef.current ?? document.createElement("canvas");
    orientedCanvas.width = orientedW;
    orientedCanvas.height = orientedH;
    const orientedCtx = orientedCanvas.getContext("2d");
    if (orientedCtx) {
      orientedCtx.clearRect(0, 0, orientedW, orientedH);
      drawOrientedImage(
        orientedCtx,
        srcCanvas,
        sourceImageData.width,
        sourceImageData.height,
        present.transform,
      );
    }
    orientedBaseCanvasRef.current = orientedCanvas;

    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }, [sourceImageData, orientedW, orientedH, present.transform]);

  // Rebuild committed composite + paint display canvas
  const paintDisplay = useCallback(
    (activeDraft: QuickEditOperation | null) => {
      const display = displayCanvasRef.current;
      const base = orientedBaseCanvasRef.current;
      if (!display || !base || orientedW <= 0 || orientedH <= 0) return;

      if (display.width !== orientedW || display.height !== orientedH) {
        display.width = orientedW;
        display.height = orientedH;
      }

      if (!activeDraft) {
        const committed =
          committedCanvasRef.current ?? document.createElement("canvas");
        committed.width = orientedW;
        committed.height = orientedH;
        renderOrientedComposite(
          committed,
          base,
          orientedW,
          orientedH,
          present.operations,
        );
        committedCanvasRef.current = committed;
        const ctx = display.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, orientedW, orientedH);
          ctx.drawImage(committed, 0, 0, orientedW, orientedH);
        }
        return;
      }

      // When drawing draft operation, render full op stack + draft smoothly
      renderOrientedComposite(display, base, orientedW, orientedH, [
        ...present.operations,
        activeDraft,
      ]);
    },
    [orientedH, orientedW, present.operations],
  );

  useEffect(() => {
    const raf = requestAnimationFrame(() => paintDisplay(draftOp));
    return () => cancelAnimationFrame(raf);
  }, [draftOp, paintDisplay, present.transform, sourceImageData]);

  // Keyboard shortcuts: Space for pan, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z/Y redo, Esc cancel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space" && !e.repeat) {
        setIsSpacePressed(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Escape") {
        activeDrawRef.current = null;
        cropDragRef.current = null;
        setDraftOp(null);
        setDraftCrop(null);
        setIsDraggingCrop(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [redo, undo]);

  const toNormalizedPoint = useCallback(
    (clientX: number, clientY: number): NormalizedPoint => {
      const stage = stageRef.current;
      if (!stage) return { x: 0.5, y: 0.5 };
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: 0.5, y: 0.5 };
      return {
        x: clamp01((clientX - rect.left) / rect.width),
        y: clamp01((clientY - rect.top) / rect.height),
      };
    },
    [],
  );

  // Paint & Blur pointer handlers
  const handleDrawPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isSpacePressed || e.button !== 0) return;
    if (workspaceMode !== "paint" && workspaceMode !== "blur") return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const pt = toNormalizedPoint(e.clientX, e.clientY);
    const minEdge = Math.max(1, Math.min(orientedW, orientedH));
    // Scale brush size relative to a 1000px reference so it feels natural on both 600px and 4K images
    const refScale = Math.max(1, minEdge / 1000);

    let nextOp: QuickEditOperation;
    if (workspaceMode === "blur") {
      const sizeRatio = (redactBrushSizePx * refScale) / minEdge;
      nextOp =
        redactGeometry === "rect"
          ? {
              id: createOpId(),
              kind: "redact",
              mode: redactMode,
              geometry: "rect",
              rect: { x: pt.x, y: pt.y, width: 0.001, height: 0.001 },
              intensity: redactIntensity,
              sizeRatio,
              color: redactSolidColor,
            }
          : {
              id: createOpId(),
              kind: "redact",
              mode: redactMode,
              geometry: "brush",
              points: [pt],
              intensity: redactIntensity,
              sizeRatio,
              color: redactSolidColor,
            };
    } else {
      const sizeRatio = (paintSizePx * refScale) / minEdge;
      if (paintTool === "eraser") {
        nextOp = {
          id: createOpId(),
          kind: "eraser",
          points: [pt],
          sizeRatio,
        };
      } else if (paintTool === "brush") {
        nextOp = {
          id: createOpId(),
          kind: "brush",
          points: [pt],
          color: paintColor,
          sizeRatio,
          opacity: paintOpacity,
        };
      } else {
        nextOp = {
          id: createOpId(),
          kind: "shape",
          shape: paintTool,
          start: pt,
          end: pt,
          color: paintColor,
          fillMode: paintFillMode,
          sizeRatio,
          opacity: paintOpacity,
        };
      }
    }

    activeDrawRef.current = nextOp;
    redactBoxStartRef.current =
      workspaceMode === "blur" && redactGeometry === "rect" ? pt : null;
    setDraftOp(nextOp);
  };

  const handleDrawPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const curr = activeDrawRef.current;
    if (!curr) return;
    e.stopPropagation();
    const pt = toNormalizedPoint(e.clientX, e.clientY);

    let updated: QuickEditOperation;
    if (curr.kind === "brush" || curr.kind === "eraser") {
      updated = { ...curr, points: [...curr.points, pt] };
    } else if (curr.kind === "shape") {
      updated = { ...curr, end: pt };
    } else if (curr.kind === "redact") {
      if (curr.geometry === "brush") {
        updated = { ...curr, points: [...(curr.points ?? []), pt] };
      } else {
        const origin = redactBoxStartRef.current ?? pt;
        const x = Math.min(origin.x, pt.x);
        const y = Math.min(origin.y, pt.y);
        const width = Math.max(0.002, Math.abs(pt.x - origin.x));
        const height = Math.max(0.002, Math.abs(pt.y - origin.y));
        updated = {
          ...curr,
          rect: { x, y, width, height },
        };
      }
    } else {
      return;
    }

    activeDrawRef.current = updated;
    setDraftOp(updated);
  };

  const handleDrawPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const curr = activeDrawRef.current;
    if (!curr) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    activeDrawRef.current = null;
    redactBoxStartRef.current = null;
    setDraftOp(null);

    if (curr.kind === "redact" && curr.geometry === "rect") {
      const r = curr.rect;
      if (!r || (r.width < 0.005 && r.height < 0.005)) return;
      pushOperation(curr);
      return;
    }

    if (
      curr.kind === "shape" &&
      Math.hypot(curr.end.x - curr.start.x, curr.end.y - curr.start.y) < 0.004
    ) {
      return;
    }

    pushOperation(curr);
  };

  // Crop handle pointer handlers
  const startCropDrag = (
    handle: CropHandle,
    e: React.PointerEvent<HTMLElement>,
  ) => {
    if (isSpacePressed || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPt = toNormalizedPoint(e.clientX, e.clientY);
    cropDragRef.current = {
      handle,
      startPt,
      startRect: { ...activeCropRect },
      activeRect: { ...activeCropRect },
    };
    setDraftCrop({ ...activeCropRect });
    setIsDraggingCrop(true);
  };

  const moveCropDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const pt = toNormalizedPoint(e.clientX, e.clientY);
    const dx = pt.x - drag.startPt.x;
    const dy = pt.y - drag.startPt.y;
    const s = drag.startRect;

    let next: NormalizedCropRect = { ...s };

    if (drag.handle === "move") {
      next.x = Math.max(0, Math.min(1 - s.width, s.x + dx));
      next.y = Math.max(0, Math.min(1 - s.height, s.y + dy));
    } else {
      let left = s.x;
      let top = s.y;
      let right = s.x + s.width;
      let bottom = s.y + s.height;

      if (drag.handle.includes("w")) left = clamp01(Math.min(right - MIN_CROP_SIZE, s.x + dx));
      if (drag.handle.includes("e")) right = clamp01(Math.max(left + MIN_CROP_SIZE, s.x + s.width + dx));
      if (drag.handle.includes("n")) top = clamp01(Math.min(bottom - MIN_CROP_SIZE, s.y + dy));
      if (drag.handle.includes("s")) bottom = clamp01(Math.max(top + MIN_CROP_SIZE, s.y + s.height + dy));

      next = {
        x: left,
        y: top,
        width: Math.max(MIN_CROP_SIZE, right - left),
        height: Math.max(MIN_CROP_SIZE, bottom - top),
      };

      const targetRatio = resolveAspectRatioValue(
        cropAspectPreset,
        orientedW,
        orientedH,
      );
      if (targetRatio && orientedW > 0 && orientedH > 0) {
        const normRatio = targetRatio / (orientedW / orientedH);
        let w = next.width;
        let h = w / normRatio;
        if (next.y + h > 1) {
          h = 1 - next.y;
          w = h * normRatio;
        }
        if (next.x + w > 1) {
          w = 1 - next.x;
          h = w / normRatio;
        }
        next = {
          x: Math.max(0, next.x),
          y: Math.max(0, next.y),
          width: Math.max(MIN_CROP_SIZE, w),
          height: Math.max(MIN_CROP_SIZE, h),
        };
      }
    }

    drag.activeRect = next;
    setDraftCrop(next);
  };

  const endCropDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    cropDragRef.current = null;
    setIsDraggingCrop(false);
    commitCropRect(drag.activeRect);
    setDraftCrop(null);
  };

  const croppedPixelRect = useMemo(
    () => getCroppedPixelRect(orientedW, orientedH, activeCropRect),
    [activeCropRect, orientedH, orientedW],
  );

  const canResetCurrentTool =
    workspaceMode === "crop"
      ? hasCropOrTransformEdits(present)
      : workspaceMode === "paint"
        ? hasPaintOperations(present)
        : workspaceMode === "blur"
          ? hasRedactOperations(present)
          : false;

  const handleResetCurrentTool = () => {
    if (workspaceMode === "crop") resetCropAndTransform();
    else if (workspaceMode === "paint") clearPaint();
    else if (workspaceMode === "blur") clearRedacts();
  };

  return (
    <div className="space-y-2.5">
      {/* Contextual Edit Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={past.length === 0}
            onClick={undo}
            title="Ctrl+Z"
            className="h-7 gap-1 px-2 text-xs"
          >
            <Undo2 size={13} />
            {t("quickEdit.undo")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={future.length === 0}
            onClick={redo}
            title="Ctrl+Shift+Z"
            className="h-7 gap-1 px-2 text-xs"
          >
            <Redo2 size={13} />
            {t("quickEdit.redo")}
          </Button>

          {workspaceMode === "crop" && orientedW > 0 && (
            <span className="ml-2 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
              {croppedPixelRect.width} × {croppedPixelRect.height} px
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canResetCurrentTool}
            onClick={handleResetCurrentTool}
            className="h-7 gap-1 px-2 text-xs"
          >
            <RotateCcw size={13} />
            {t("quickEdit.resetTool")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!hasAnyQuickEdits(present)}
            onClick={resetAll}
            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400"
          >
            {t("quickEdit.resetAll")}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={exitEditToCompare}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <Check size={13} />
            {t("quickEdit.done")}
          </Button>
        </div>
      </div>

      {/* Interactive Viewport */}
      <CanvasViewportShell
        zoom={zoom}
        panX={panX}
        panY={panY}
        onZoomChange={onZoomChange}
        onPanChange={onPanChange}
        containerHeight={containerHeight}
        onHeightChange={setContainerHeight}
        interactionMode={isSpacePressed ? "pan" : "zoom"}
        applyTransformToChildren={true}
        className={className || "h-[480px]"}
      >
        <div
          ref={stageRef}
          data-viewer-interactive={isSpacePressed ? "false" : "true"}
          className="relative flex max-h-full max-w-full items-center justify-center shadow-sm"
          style={
            orientedW > 0 && orientedH > 0
              ? { aspectRatio: `${orientedW} / ${orientedH}` }
              : undefined
          }
        >
          <canvas
            ref={displayCanvasRef}
            onPointerDown={handleDrawPointerDown}
            onPointerMove={handleDrawPointerMove}
            onPointerUp={handleDrawPointerUp}
            onPointerCancel={handleDrawPointerUp}
            className={`block max-h-full max-w-full rounded-sm object-contain ${
              isSpacePressed
                ? "cursor-grab"
                : workspaceMode === "paint" || workspaceMode === "blur"
                  ? "cursor-crosshair"
                  : "cursor-default"
            }`}
            style={{
              width: "100%",
              height: "100%",
              maxHeight: `${Math.max(160, containerHeight - 24)}px`,
            }}
          />

          {/* Subtle crop boundary indicator while in Paint/Blur */}
          {workspaceMode !== "crop" && present.cropRect && (
            <div
              className="pointer-events-none absolute border border-dashed border-sky-400/80"
              style={{
                left: `${present.cropRect.x * 100}%`,
                top: `${present.cropRect.y * 100}%`,
                width: `${present.cropRect.width * 100}%`,
                height: `${present.cropRect.height * 100}%`,
              }}
            />
          )}

          {/* Interactive Crop Overlay */}
          {workspaceMode === "crop" && !isSpacePressed && (
            <div className="absolute inset-0">
              {/* Dimmed regions outside crop rect */}
              <div
                className="pointer-events-none absolute left-0 right-0 top-0 bg-slate-950/55"
                style={{ height: `${activeCropRect.y * 100}%` }}
              />
              <div
                className="pointer-events-none absolute bottom-0 left-0 right-0 bg-slate-950/55"
                style={{
                  top: `${(activeCropRect.y + activeCropRect.height) * 100}%`,
                }}
              />
              <div
                className="pointer-events-none absolute left-0 bg-slate-950/55"
                style={{
                  top: `${activeCropRect.y * 100}%`,
                  height: `${activeCropRect.height * 100}%`,
                  width: `${activeCropRect.x * 100}%`,
                }}
              />
              <div
                className="pointer-events-none absolute right-0 bg-slate-950/55"
                style={{
                  top: `${activeCropRect.y * 100}%`,
                  height: `${activeCropRect.height * 100}%`,
                  left: `${(activeCropRect.x + activeCropRect.width) * 100}%`,
                }}
              />

              {/* Active Crop Box */}
              <div
                data-testid="quick-edit-crop-box"
                onPointerDown={(e) => startCropDrag("move", e)}
                onPointerMove={moveCropDrag}
                onPointerUp={endCropDrag}
                onPointerCancel={endCropDrag}
                className="absolute cursor-move border-2 border-sky-400 shadow-[0_0_0_1px_rgba(15,23,42,0.5)]"
                style={{
                  left: `${activeCropRect.x * 100}%`,
                  top: `${activeCropRect.y * 100}%`,
                  width: `${activeCropRect.width * 100}%`,
                  height: `${activeCropRect.height * 100}%`,
                }}
              >
                {/* Rule-of-thirds grid while dragging */}
                {isDraggingCrop && (
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    <div className="border-b border-r border-white/40" />
                    <div className="border-b border-r border-white/40" />
                    <div className="border-b border-white/40" />
                    <div className="border-b border-r border-white/40" />
                    <div className="border-b border-r border-white/40" />
                    <div className="border-b border-white/40" />
                    <div className="border-r border-white/40" />
                    <div className="border-r border-white/40" />
                    <div />
                  </div>
                )}

                {/* 8 Resize Handles */}
                {(
                  [
                    ["nw", "-left-1.5 -top-1.5 cursor-nwse-resize"],
                    ["n", "left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize"],
                    ["ne", "-right-1.5 -top-1.5 cursor-nesw-resize"],
                    ["e", "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize"],
                    ["se", "-bottom-1.5 -right-1.5 cursor-nwse-resize"],
                    ["s", "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"],
                    ["sw", "-bottom-1.5 -left-1.5 cursor-nesw-resize"],
                    ["w", "-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize"],
                  ] as const
                ).map(([handle, posClass]) => (
                  <div
                    key={handle}
                    onPointerDown={(e) => startCropDrag(handle, e)}
                    onPointerMove={moveCropDrag}
                    onPointerUp={endCropDrag}
                    onPointerCancel={endCropDrag}
                    className={`absolute h-3 w-3 rounded-sm border border-slate-900 bg-white shadow ${posClass}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </CanvasViewportShell>
    </div>
  );
}
