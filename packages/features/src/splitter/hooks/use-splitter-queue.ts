import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@imify/i18n";
import { mapQuickExportToEngineConfig, type QuickExportFormat } from "@imify/core";
import { readImageDimensionsFromHeader } from "@imify/core/image-dimensions";
import type { ImageFormat } from "@imify/core/types";
import { toast } from "@imify/stores";
import {
  createThumbnailUrl,
  decodeFileToImageSource,
  isCommonImageFile,
} from "../../shared/image-file-utils";

export interface SplitterImageItem {
  id: string;
  file: File;
  previewUrl: string;
  thumbnailUrl: string;
  originalWidth: number;
  originalHeight: number;
}

const IMPORT_CONCURRENCY = 4;
const THUMB_MAX_WIDTH = 256;

function revokeImageItemUrls(item: SplitterImageItem): void {
  URL.revokeObjectURL(item.previewUrl);
  if (item.thumbnailUrl !== item.previewUrl) {
    URL.revokeObjectURL(item.thumbnailUrl);
  }
}

async function resolveImageDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
  const probed = await readImageDimensionsFromHeader(file);
  if (probed && probed.width > 0 && probed.height > 0) {
    return probed;
  }

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return { width: bitmap.width, height: bitmap.height };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to HTMLImageElement below.
    }
  }

  const img = await decodeFileToImageSource(file);
  return { width: img.naturalWidth, height: img.naturalHeight };
}

async function prepareSplitterImageItem(file: File): Promise<SplitterImageItem> {
  const [dimensions, thumbnailUrl] = await Promise.all([
    resolveImageDimensions(file),
    createThumbnailUrl(file, THUMB_MAX_WIDTH, 0.78),
  ]);

  return {
    id: `splitter_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    file,
    previewUrl: URL.createObjectURL(file),
    thumbnailUrl,
    originalWidth: dimensions.width,
    originalHeight: dimensions.height,
  };
}

export function useSplitterQueue(exportFormat: QuickExportFormat) {
  const { t } = useTranslation("splitter");
  const [images, setImages] = useState<SplitterImageItem[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const imagesRef = useRef<SplitterImageItem[]>([]);

  const activeImage = useMemo(
    () =>
      images.find((image) => image.id === activeImageId) ?? images[0] ?? null,
    [activeImageId, images],
  );

  const mismatchWarningText = useMemo(() => {
    if (images.length <= 1) {
      return null;
    }

    const first = images[0];
    if (!first) {
      return null;
    }

    const mismatchCount = images.filter(
      (image) =>
        image.originalWidth !== first.originalWidth ||
        image.originalHeight !== first.originalHeight,
    ).length;

    if (mismatchCount === 0) {
      return null;
    }

    return t("dimensionMismatchText", {
      count: mismatchCount,
      width: first.originalWidth,
      height: first.originalHeight,
    });
  }, [images, t]);

  useEffect(() => {
    if (images.length === 0) {
      setActiveImageId(null);
      return;
    }

    if (!activeImageId || !images.some((entry) => entry.id === activeImageId)) {
      setActiveImageId(images[0].id);
    }
  }, [activeImageId, images]);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    return () => {
      imagesRef.current.forEach(revokeImageItemUrls);
    };
  }, []);

  const appendFiles = useCallback(
    async (incomingFiles: File[]): Promise<boolean> => {
      const imageFiles = incomingFiles.filter(isCommonImageFile);
      if (imageFiles.length === 0) {
        return false;
      }

      const targetFormat = mapQuickExportToEngineConfig(exportFormat)
        .targetFormat as ImageFormat;
      const toastId = `splitter_import_${Date.now()}`;
      toast.progress({
        id: toastId,
        fileName: `Importing ${imageFiles.length} images`,
        targetFormat,
        status: "processing",
        percent: 5,
        message: "Preparing image import...",
      });

      const preparedResults: Array<SplitterImageItem | null> = new Array(
        imageFiles.length,
      ).fill(null);
      let nextIndex = 0;
      let completed = 0;

      const workerCount = Math.min(IMPORT_CONCURRENCY, imageFiles.length);
      const runSlot = async () => {
        while (nextIndex < imageFiles.length) {
          const current = nextIndex;
          nextIndex += 1;
          try {
            preparedResults[current] = await prepareSplitterImageItem(
              imageFiles[current],
            );
          } catch {
            // Skip unreadable image files without aborting the batch.
          }
          completed += 1;
          const percent = Math.min(
            90,
            5 + Math.round((completed / imageFiles.length) * 85),
          );
          toast.progress({
            id: toastId,
            fileName: `Importing ${imageFiles.length} images`,
            targetFormat,
            status: "processing",
            percent,
            message: `Preparing images ${completed}/${imageFiles.length}...`,
          });
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => runSlot()));

      const preparedItems = preparedResults.filter(
        (item): item is SplitterImageItem => item !== null,
      );

      if (preparedItems.length === 0) {
        toast.progress({
          id: toastId,
          fileName: "Image import failed",
          targetFormat,
          status: "error",
          percent: 100,
          message: "No valid images were imported.",
        });
        return false;
      }

      setImages((current) => [...current, ...preparedItems]);
      setActiveImageId((currentId) => currentId ?? preparedItems[0].id);

      toast.progress({
        id: toastId,
        fileName: "Image import complete",
        targetFormat,
        status: "success",
        percent: 100,
        message: `Imported ${preparedItems.length} image${preparedItems.length === 1 ? "" : "s"}.`,
      });
      return true;
    },
    [exportFormat],
  );

  const removeImage = useCallback((imageId: string) => {
    setImages((current) => {
      const removed = current.find((image) => image.id === imageId);
      if (removed) {
        revokeImageItemUrls(removed);
      }
      return current.filter((image) => image.id !== imageId);
    });
  }, []);

  const clearAll = useCallback(() => {
    setImages((current) => {
      current.forEach(revokeImageItemUrls);
      return [];
    });
    setActiveImageId(null);
  }, []);

  const reorderImage = useCallback((fromIndex: number, toIndex: number) => {
    setImages((current) => arrayMove(current, fromIndex, toIndex));
  }, []);

  return {
    images,
    activeImage,
    activeImageId,
    setActiveImageId,
    mismatchWarningText,
    appendFiles,
    removeImage,
    clearAll,
    reorderImage,
  };
}
