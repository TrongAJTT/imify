"use client";

import { useEffect, useState, type RefObject } from "react";

export interface ElementSize {
  width: number;
  height: number;
}

export interface UseElementSizeOptions {
  initialWidth?: number;
  initialHeight?: number;
  minWidth?: number;
  minHeight?: number;
  enabled?: boolean;
}

/**
 * Observes an element's content box via ResizeObserver with equality deduplication
 * so canvas/Konva stages stay synced to their flex container without manual height state.
 */
export function useElementSize<T extends HTMLElement>(
  ref: RefObject<T | null>,
  options: UseElementSizeOptions = {},
): ElementSize {
  const {
    initialWidth = 0,
    initialHeight = 0,
    minWidth = 0,
    minHeight = 0,
    enabled = true,
  } = options;

  const [size, setSize] = useState<ElementSize>(() => ({
    width: Math.max(minWidth, initialWidth),
    height: Math.max(minHeight, initialHeight),
  }));

  useEffect(() => {
    if (!enabled) return;
    const element = ref.current;
    if (!element) return;

    const update = (rawWidth: number, rawHeight: number) => {
      const width = Math.max(minWidth, Math.floor(rawWidth));
      const height = Math.max(minHeight, Math.floor(rawHeight));
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    };

    update(element.clientWidth, element.clientHeight);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      update(entry.contentRect.width, entry.contentRect.height);
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, minWidth, minHeight, enabled]);

  return size;
}
