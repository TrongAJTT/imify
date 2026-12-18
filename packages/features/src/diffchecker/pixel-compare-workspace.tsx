"use client";

import React, { useMemo, type ReactNode } from "react";
import { AlertCircle, Info, Loader2 } from "lucide-react";
import type {
  DiffAlignAnchor,
  DiffAlignMode,
  DiffViewMode,
  MultiImageLayout2,
  MultiImageLayout3,
  MultiImageLayout4,
} from "./types";
import type { PreviewSource } from "@imify/engine/preview";
import { MutedText, Tooltip } from "@imify/ui";
import { ViewerOverlay } from "./viewer-overlay";
import { ViewerShell } from "./viewer-shell";
import { ViewerSideBySide, type MultiImageItem } from "./viewer-side-by-side";
import { ViewerSplit } from "./viewer-split";
import { usePreviewSlot } from "./use-preview-slot";
import { useTranslation } from "@imify/i18n";

type CompareWorkspaceMode = Extract<
  DiffViewMode,
  "split" | "side_by_side" | "overlay"
>;

interface PixelCompareWorkspaceProps {
  mode: CompareWorkspaceMode;
  imageDataA?: ImageData | null;
  imageDataB?: ImageData | null;
  sourceA?: PreviewSource | null;
  sourceB?: PreviewSource | null;
  zoom: number;
  panX: number;
  panY: number;
  onZoomChange: (zoom: number) => void;
  onPanChange: (x: number, y: number) => void;
  splitPosition?: number;
  onSplitChange?: (position: number) => void;
  overlayOpacity?: number;
  className?: string;
  labelA?: string;
  labelB?: string;
  preferredMimeTypeA?: string;
  preferredMimeTypeB?: string;
  maxPreviewDimension?: number;
  isProcessing?: boolean;
  emptyFallback?: ReactNode;
  bgColorB?: string | null;
  multiImages?: MultiImageItem[];
  alignAnchor?: DiffAlignAnchor;
  alignMode?: DiffAlignMode;
  multiImageLayout2?: MultiImageLayout2;
  multiImageLayout3?: MultiImageLayout3;
  multiImageLayout4?: MultiImageLayout4;
}

function PreviewLoadingOverlay() {
  const { t } = useTranslation("diffchecker");
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/15">
      <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 shadow-md dark:border-slate-600 dark:bg-slate-900">
        <Loader2 size={18} className="animate-spin text-sky-500" />
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {t("renderingPreview")}
        </span>
      </div>
    </div>
  );
}

export function PixelCompareWorkspace({
  mode,
  imageDataA = null,
  imageDataB = null,
  sourceA = null,
  sourceB = null,
  zoom,
  panX,
  panY,
  onZoomChange,
  onPanChange,
  splitPosition = 50,
  onSplitChange,
  overlayOpacity = 75,
  className,
  labelA = "A",
  labelB = "B",
  maxPreviewDimension,
  isProcessing = false,
  emptyFallback,
  bgColorB = null,
  multiImages,
  alignAnchor,
  alignMode,
  multiImageLayout2,
  multiImageLayout3,
  multiImageLayout4,
}: PixelCompareWorkspaceProps) {
  const effectiveSourceA = useMemo<PreviewSource | null>(() => {
    if (sourceA) return sourceA;
    if (imageDataA) return { kind: "image-data", imageData: imageDataA };
    return null;
  }, [sourceA, imageDataA]);

  const effectiveSourceB = useMemo<PreviewSource | null>(() => {
    if (sourceB) return sourceB;
    if (imageDataB) return { kind: "image-data", imageData: imageDataB };
    return null;
  }, [sourceB, imageDataB]);

  const slotA = usePreviewSlot(effectiveSourceA, maxPreviewDimension);
  const slotB = usePreviewSlot(effectiveSourceB, maxPreviewDimension);

  const previewA = slotA.result;
  const previewB = slotB.result;
  const isRendering = slotA.isRendering || slotB.isRendering;
  const isDegraded =
    previewA?.fidelity === "degraded" || previewB?.fidelity === "degraded";
  const isDownscaled =
    previewA?.fidelity === "downscaled" || previewB?.fidelity === "downscaled";

  const { t } = useTranslation("diffchecker");
  const hasPreviews = Boolean(previewA?.objectUrl && previewB?.objectUrl);
  const isBusy = isProcessing || isRendering;

  const displayLabelA = labelA === "A" ? t("imageA") : labelA;
  const displayLabelB = labelB === "B" ? t("imageB") : labelB;

  return (
    <ViewerShell
      className={className}
      zoom={zoom}
      panX={panX}
      panY={panY}
      onZoomChange={onZoomChange}
      onPanChange={onPanChange}
    >
      {hasPreviews && mode === "split" && previewA && previewB ? (
        <ViewerSplit
          urlA={previewA.objectUrl}
          urlB={previewB.objectUrl}
          labelA={displayLabelA}
          labelB={displayLabelB}
          splitPosition={splitPosition}
          onSplitChange={onSplitChange ?? (() => undefined)}
          zoom={zoom}
          panX={panX}
          panY={panY}
          bgColorB={bgColorB}
        />
      ) : null}
      {mode === "side_by_side" ? (
        multiImages && multiImages.length >= 2 ? (
          <ViewerSideBySide
            images={multiImages}
            zoom={zoom}
            panX={panX}
            panY={panY}
            alignAnchor={alignAnchor}
            alignMode={alignMode}
            multiImageLayout2={multiImageLayout2}
            multiImageLayout3={multiImageLayout3}
            multiImageLayout4={multiImageLayout4}
          />
        ) : hasPreviews && previewA && previewB ? (
          <ViewerSideBySide
            images={[
              { label: displayLabelA, url: previewA.objectUrl },
              {
                label: displayLabelB,
                url: previewB.objectUrl,
                bgColor: bgColorB,
              },
            ]}
            zoom={zoom}
            panX={panX}
            panY={panY}
            alignAnchor={alignAnchor}
            alignMode={alignMode}
            multiImageLayout2={multiImageLayout2}
          />
        ) : null
      ) : null}
      {hasPreviews && mode === "overlay" && previewA && previewB ? (
        <ViewerOverlay
          urlA={previewA.objectUrl}
          urlB={previewB.objectUrl}
          opacity={overlayOpacity}
          zoom={zoom}
          panX={panX}
          panY={panY}
        />
      ) : null}
      {!hasPreviews && !isBusy ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center px-6 text-center">
          {emptyFallback ?? <MutedText>{t("previewUnavailable")}</MutedText>}
        </div>
      ) : null}
      {(isDegraded || isDownscaled) && hasPreviews && (
        <div className="absolute bottom-4 left-3 z-30 rounded-md border border-slate-200 bg-white/95 p-1 shadow-xs dark:border-slate-700 dark:bg-slate-900/95">
          <Tooltip
            content={
              isDegraded
                ? t("tooltips.fallbackPreviewWarning")
                : t("tooltips.downscaledPreviewNotice", {
                    defaultValue:
                      "Preview is scaled down to save memory; exported output keeps full resolution.",
                  })
            }
          >
            <div
              className={`flex h-5 w-5 items-center justify-center rounded-full ${
                isDegraded
                  ? "text-rose-500"
                  : "text-amber-500 dark:text-amber-400"
              }`}
            >
              {isDegraded ? <AlertCircle size={15} /> : <Info size={15} />}
            </div>
          </Tooltip>
        </div>
      )}
      {isBusy ? <PreviewLoadingOverlay /> : null}
    </ViewerShell>
  );
}
