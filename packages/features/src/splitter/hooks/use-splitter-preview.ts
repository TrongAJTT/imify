import { useEffect, useMemo, useRef, useState } from "react";
import {
  COLOR_MATCH_GRID_FALLBACK_WARNING,
  buildSplitterSplitPlan,
  splitterNeedsPixelData,
  type SplitterSplitPlan,
  type SplitterSplitSettings,
} from "@imify/core/splitter";
import { decodeFileToImageData } from "@imify/engine/image-pipeline/decode-image-data";
import { computeSplitPlanOffThread } from "@imify/engine/splitter";
import type { SplitterImageItem } from "./use-splitter-queue";

const PIXEL_SCAN_DEBOUNCE_MS = 120;

function formatVisibleWarnings(warnings: string[]): string | null {
  const visible = warnings.filter(
    (warning) => warning !== COLOR_MATCH_GRID_FALLBACK_WARNING,
  );
  return visible.length > 0 ? visible.join(" ") : null;
}

/**
 * Computes splitter preview plans with:
 * - Zero-latency synchronous planning for geometric modes (no flicker when dragging guides).
 * - Per-image cached ImageData and debounced Worker execution for pixel-scan modes.
 * - Full immunity to visual-only changes such as `guideColor`.
 */
export function useSplitterPreview(
  activeImage: SplitterImageItem | null,
  splitSettings: SplitterSplitSettings,
) {
  const needsPixels = splitterNeedsPixelData(splitSettings);

  // Strip visual-only properties (like guideColor) so changing guide appearance never recomputes.
  const planSettings = useMemo<SplitterSplitSettings>(
    () => ({
      ...splitSettings,
      guideColor: "",
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      splitSettings.mode,
      splitSettings.direction,
      splitSettings.basicMethod,
      splitSettings.advancedMethod,
      splitSettings.horizontalOrder,
      splitSettings.verticalOrder,
      splitSettings.gridTraversal,
      splitSettings.countX,
      splitSettings.countY,
      splitSettings.percentX,
      splitSettings.percentY,
      splitSettings.pixelX,
      splitSettings.pixelY,
      splitSettings.pixelPatternX,
      splitSettings.pixelPatternY,
      splitSettings.percentPatternX,
      splitSettings.percentPatternY,
      splitSettings.colorMatchOffset,
      splitSettings.colorMatchSkipPixels,
      splitSettings.colorMatchSkipBefore,
      splitSettings.colorMatchTolerance,
      splitSettings.colorMatchSafeZoneEnabled,
      splitSettings.colorMatchSafeVarianceThreshold,
      splitSettings.colorMatchSafeSearchRadius,
      splitSettings.colorMatchSafeSearchStep,
      splitSettings.colorMatchSafeSelectionMode,
      splitSettings.colorRules,
      splitSettings.customGuides,
      splitSettings.socialTargetRatio,
      splitSettings.socialOverflowMode,
      splitSettings.socialPadColor,
      splitSettings.gridColumns,
      splitSettings.gridRows,
      splitSettings.gridMarginX,
      splitSettings.gridMarginY,
      splitSettings.gridGutterX,
      splitSettings.gridGutterY,
      splitSettings.gridRemainderMode,
      splitSettings.spriteAlphaThreshold,
      splitSettings.spriteConnectivity,
      splitSettings.spriteMinArea,
      splitSettings.spritePadding,
      splitSettings.spriteSortMode,
    ],
  );

  // Fast synchronous plan for geometric modes (no flicker, zero allocations for pixel buffers).
  const syncPlan = useMemo<SplitterSplitPlan | null>(() => {
    if (!activeImage || needsPixels) {
      return null;
    }
    return buildSplitterSplitPlan({
      width: activeImage.originalWidth,
      height: activeImage.originalHeight,
      settings: planSettings,
    });
  }, [activeImage, needsPixels, planSettings]);

  const [asyncPlan, setAsyncPlan] = useState<SplitterSplitPlan | null>(null);
  const [asyncWarningText, setAsyncWarningText] = useState<string | null>(null);
  const [isComputingAsync, setIsComputingAsync] = useState(false);

  const decodedCacheRef = useRef<{
    imageId: string;
    imageData: ImageData;
  } | null>(null);
  const requestIdRef = useRef(0);

  // Clear cached ImageData when leaving pixel-scan modes or clearing active image.
  useEffect(() => {
    if (!activeImage || !needsPixels) {
      decodedCacheRef.current = null;
      setAsyncPlan(null);
      setAsyncWarningText(null);
      setIsComputingAsync(false);
    }
  }, [activeImage, needsPixels]);

  // Debounced off-main-thread calculation for color_match / auto_sprite.
  useEffect(() => {
    if (!activeImage || !needsPixels) {
      return;
    }

    const requestId = ++requestIdRef.current;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        setIsComputingAsync(true);
        try {
          let cached = decodedCacheRef.current;
          if (!cached || cached.imageId !== activeImage.id) {
            const decoded = await decodeFileToImageData(activeImage.file);
            if (cancelled || requestIdRef.current !== requestId) {
              return;
            }
            cached = { imageId: activeImage.id, imageData: decoded.imageData };
            decodedCacheRef.current = cached;
          }

          const nextPlan = await computeSplitPlanOffThread({
            width: cached.imageData.width,
            height: cached.imageData.height,
            settings: planSettings,
            imageData: cached.imageData,
          });

          if (cancelled || requestIdRef.current !== requestId) {
            return;
          }

          setAsyncPlan(nextPlan);
          setAsyncWarningText(formatVisibleWarnings(nextPlan.warnings));
        } catch (error) {
          if (cancelled || requestIdRef.current !== requestId) {
            return;
          }
          const message =
            error instanceof Error && error.message.trim()
              ? error.message
              : "Unable to compute splitter preview.";
          setAsyncWarningText(message);
        } finally {
          if (!cancelled && requestIdRef.current === requestId) {
            setIsComputingAsync(false);
          }
        }
      })();
    }, PIXEL_SCAN_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeImage, needsPixels, planSettings]);

  const previewPlan = needsPixels ? asyncPlan : syncPlan;
  const previewPlanWarningText = needsPixels
    ? asyncWarningText
    : syncPlan
      ? formatVisibleWarnings(syncPlan.warnings)
      : null;

  return {
    previewPlan,
    previewPlanWarningText,
    isComputingPreview: needsPixels ? isComputingAsync : false,
    setPreviewPlanWarningText: setAsyncWarningText,
  };
}
