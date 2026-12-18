"use client";

import { useEffect, useRef, useState } from "react";
import {
  resolvePreview,
  type PreviewRenderResult,
  type PreviewSource,
} from "@imify/engine/preview";

export interface UsePreviewSlotState {
  result: PreviewRenderResult | null;
  isRendering: boolean;
}

/**
 * Independently resolves a single preview slot (A or B) via the adaptive
 * PreviewPipeline, managing objectUrl ownership, revocation, and cancellation.
 */
export function usePreviewSlot(
  source: PreviewSource | null | undefined,
  maxDimension?: number,
): UsePreviewSlotState {
  const [result, setResult] = useState<PreviewRenderResult | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const activeOwnedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (activeOwnedUrlRef.current) {
        URL.revokeObjectURL(activeOwnedUrlRef.current);
        activeOwnedUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!source) {
      if (activeOwnedUrlRef.current) {
        URL.revokeObjectURL(activeOwnedUrlRef.current);
        activeOwnedUrlRef.current = null;
      }
      setResult(null);
      setIsRendering(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setIsRendering(true);

    void resolvePreview(source, {
      maxDimension,
      signal: controller.signal,
    })
      .then((next) => {
        if (cancelled || controller.signal.aborted) {
          if (next.ownsObjectUrl) {
            URL.revokeObjectURL(next.objectUrl);
          }
          return;
        }

        if (
          activeOwnedUrlRef.current &&
          activeOwnedUrlRef.current !== next.objectUrl
        ) {
          URL.revokeObjectURL(activeOwnedUrlRef.current);
        }
        activeOwnedUrlRef.current = next.ownsObjectUrl ? next.objectUrl : null;
        setResult(next);
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setResult(null);
        }
      })
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) {
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [source, maxDimension]);

  return { result, isRendering };
}
