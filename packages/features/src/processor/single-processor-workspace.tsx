"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Columns,
  Crop,
  EyeOff,
  ImagePlus,
  LayoutGrid,
  Paintbrush,
} from "lucide-react";
import { toUserFacingConversionError } from "@imify/core/error-utils";
import {
  buildSmartOutputFileName,
  readImageDimensions,
} from "@imify/core/file-name-pattern";
import { fetchRemoteImageAsFile } from "@imify/engine/converter/remote-image-import";
import type { PreviewSource } from "@imify/engine/preview";
import { decodeFileToImageData } from "@imify/engine/image-pipeline/decode-image-data";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { useWatermarkStore } from "@imify/stores/stores/watermark-store";
import { useTranslation } from "@imify/i18n";
import { consumePendingToolFile } from "../shared/workspace-file-handoff";
import {
  Button,
  EmptyDropCard,
  Heading,
  MutedText,
  SegmentedControl,
} from "@imify/ui";
import { promptRenameInput } from "@imify/stores";
import { PixelCompareWorkspace } from "../diffchecker/pixel-compare-workspace";
import { WorkspaceCanvasLayout } from "../workspace-shell/workspace-canvas-layout";
import {
  COMMON_IMAGE_ACCEPT,
  isCommonImageFile,
  sanitizeFile,
} from "../shared/image-file-utils";
import { useClipboardImageIntake } from "../shared/use-clipboard-image-intake";
import {
  downloadWithFilename,
  formatBytes,
} from "./processor-utils";
import {
  buildEffectiveProcessorConfig,
  executeProcessorItem,
  prepareWatermarkExecutionContext,
} from "./processor-pipeline";
import { useProcessorContextConfig } from "./use-processor-context-config";
import { QuickEditCanvas } from "./quick-edit/quick-edit-canvas";
import {
  hasCropOrTransformEdits,
  hasPaintOperations,
  hasRedactOperations,
  useSingleQuickEditStore,
} from "./quick-edit/quick-edit-store";

const PREVIEW_DEBOUNCE_MS = 420;
const IMPACT_CHIP_BREAKPOINT_PX = 500;
const STATS_ROW_BREAKPOINT_PX = 380;

interface ImageMeta {
  width: number;
  height: number;
  ratioLabel: string;
}
interface NameDimensions {
  width: number;
  height: number;
}

function toOutputFilenameWithExtension(
  nameOrBase: string,
  extension: string,
): string {
  const base = nameOrBase.replace(/\.[^.]+$/, "") || "image";
  return `${base}.${extension}`;
}

function toAspectRatioLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return "-";
  const gcd = (a: number, b: number): number => (!b ? a : gcd(b, a % b));
  const divisor = gcd(width, height);
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

function toImageMeta(width: number, height: number): ImageMeta {
  return { width, height, ratioLabel: toAspectRatioLabel(width, height) };
}

function describeDeltaRatio(
  originalSize: number,
  outputSize: number,
): { label: string; className: string } {
  if (originalSize <= 0)
    return { label: "0%", className: "text-slate-500 dark:text-slate-400" };
  const ratio = ((outputSize - originalSize) / originalSize) * 100;
  const absRatio = Math.abs(ratio).toFixed(1);
  if (ratio < 0)
    return {
      label: `-${absRatio}%`,
      className: "text-emerald-600 dark:text-emerald-400",
    };
  if (ratio > 0)
    return {
      label: `+${absRatio}%`,
      className: "text-rose-600 dark:text-rose-400",
    };
  return { label: "0%", className: "text-slate-500 dark:text-slate-400" };
}

export function SingleProcessorWorkspace({
  consumePendingOptimizeFile,
  consumePendingImportUrl,
}: {
  consumePendingOptimizeFile?: () => File | null;
  consumePendingImportUrl?: () => string | null;
} = {}) {
  const { t } = useTranslation("processor");
  const { config: singleConfig } = useProcessorContextConfig("single");
  const {
    targetFormat,
    quality,
    formatOptions,
    resizeMode,
    resizeValue,
    resizeApplyTo,
    resizeWidth,
    resizeHeight,
    resizeAspectMode,
    resizeAspectRatio,
    resizeAnchor,
    resizeFitMode,
    resizeContainBackground,
    resizeResamplingAlgorithm,
    paperSize,
    dpi,
    stripExif,
    fileNamePattern,
  } = singleConfig;
  const watermark = useWatermarkStore(
    (state) => state.contextWatermarks.single,
  );

  const syncResizeToSource = useBatchStore((state) => state.syncResizeToSource);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceImageData, setSourceImageData] = useState<ImageData | null>(
    null,
  );
  const [compareSourceBlob, setCompareSourceBlob] = useState<Blob | null>(null);
  const [compareSourceDims, setCompareSourceDims] = useState<ImageMeta | null>(
    null,
  );
  const [sourceMeta, setSourceMeta] = useState<ImageMeta | null>(null);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultMeta, setResultMeta] = useState<ImageMeta | null>(null);
  const [resultOutputExtension, setResultOutputExtension] = useState<
    string | null
  >(null);
  const [resultNameDimensions, setResultNameDimensions] =
    useState<NameDimensions | null>(null);
  const [resultFileName, setResultFileName] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isImportingUrl, setIsImportingUrl] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const workspaceMode = useSingleQuickEditStore((s) => s.workspaceMode);
  const setWorkspaceMode = useSingleQuickEditStore((s) => s.setWorkspaceMode);
  const quickEditPresent = useSingleQuickEditStore((s) => s.present);
  const resetQuickEdits = useSingleQuickEditStore((s) => s.resetAll);
  const isEditingMode =
    workspaceMode === "crop" ||
    workspaceMode === "paint" ||
    workspaceMode === "blur";
  const [splitPosition, setSplitPosition] = useState(50);
  const [zoom, setZoom] = useState(100);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [showImpactChip, setShowImpactChip] = useState(false);
  const [stackStatsCards, setStackStatsCards] = useState(false);
  const [processTime, setProcessTime] = useState<number | null>(null);
  const requestSequenceRef = useRef(0);
  const attachSequenceRef = useRef(0);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const fileNamePatternRef = useRef(fileNamePattern);
  fileNamePatternRef.current = fileNamePattern;
  const lastSyncedDimsRef = useRef<{ width: number; height: number } | null>(
    null,
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeAbortControllerRef.current?.abort();
      activeAbortControllerRef.current = null;
    };
  }, []);

  const effectiveConfig = useMemo(
    () =>
      buildEffectiveProcessorConfig("single", {
        targetFormat,
        quality,
        formatOptions,
        resizeMode,
        resizeValue,
        resizeApplyTo,
        resizeWidth,
        resizeHeight,
        resizeAspectMode,
        resizeAspectRatio,
        resizeAnchor,
        resizeFitMode,
        resizeContainBackground,
        resizeResamplingAlgorithm,
        paperSize,
        dpi,
      }),
    [
      targetFormat,
      resizeMode,
      quality,
      formatOptions,
      resizeValue,
      resizeApplyTo,
      resizeWidth,
      resizeHeight,
      resizeAspectMode,
      resizeAspectRatio,
      resizeAnchor,
      resizeFitMode,
      resizeContainBackground,
      resizeResamplingAlgorithm,
      paperSize,
      dpi,
    ],
  );

  const resetViewport = () => {
    setZoom(100);
    setPanX(0);
    setPanY(0);
  };
  const clearAll = () => {
    activeAbortControllerRef.current?.abort();
    activeAbortControllerRef.current = null;
    setSourceFile(null);
    setSourceImageData(null);
    setCompareSourceBlob(null);
    setCompareSourceDims(null);
    setSourceMeta(null);
    setErrorText(null);
    setResultBlob(null);
    setResultMeta(null);
    setResultOutputExtension(null);
    setResultNameDimensions(null);
    setResultFileName("");
    resetQuickEdits();
    lastSyncedDimsRef.current = null;
    resetViewport();
  };

  const attachSingleFile = async (rawFile: File) => {
    const attachSequence = ++attachSequenceRef.current;
    if (!isCommonImageFile(rawFile)) {
      setErrorText(t("chooseImageError"));
      return;
    }
    clearAll();

    // Eagerly materialize and sanitize the Android content:// URI File immediately.
    const file = await sanitizeFile(rawFile);
    if (!isMountedRef.current || attachSequenceRef.current !== attachSequence) return;

    setSourceFile(file);
    try {
      const dims = await readImageDimensions(file);
      if (!isMountedRef.current || attachSequenceRef.current !== attachSequence) return;
      if (dims && dims.width > 0 && dims.height > 0) {
        const meta = toImageMeta(dims.width, dims.height);
        setSourceMeta(meta);
        lastSyncedDimsRef.current = { width: meta.width, height: meta.height };
        syncResizeToSource(meta.width, meta.height, "single");
      } else {
        const decodedSource = await decodeFileToImageData(file);
        if (!isMountedRef.current || attachSequenceRef.current !== attachSequence) return;
        setSourceImageData(decodedSource.imageData);
        const meta = toImageMeta(decodedSource.width, decodedSource.height);
        setSourceMeta(meta);
        lastSyncedDimsRef.current = { width: meta.width, height: meta.height };
        syncResizeToSource(meta.width, meta.height, "single");
      }
    } catch (error) {
      if (!isMountedRef.current || attachSequenceRef.current !== attachSequence) return;
      clearAll();
      setErrorText(toUserFacingConversionError(error, t("decodeError")));
    }
  };

  const onAppendFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const firstImageFile = Array.from(files).find((file) =>
      isCommonImageFile(file),
    );
    if (firstImageFile) void attachSingleFile(firstImageFile);
  };
  const importFromImageUrls = async (urls: string[]) => {
    const firstUrl = urls[0];
    if (!firstUrl) return;
    setIsImportingUrl(true);
    setErrorText(null);
    try {
      await attachSingleFile(await fetchRemoteImageAsFile(firstUrl));
    } catch (error) {
      setErrorText(
        error instanceof Error && error.message.trim()
          ? error.message
          : t("importError"),
      );
    } finally {
      setIsImportingUrl(false);
    }
  };

  useClipboardImageIntake({
    mode: "single",
    onImages: (files) => {
      if (files[0]) void attachSingleFile(files[0]);
    },
    onUrls: importFromImageUrls,
    enabled: !sourceFile,
  });

  // Lazy-decode source ImageData only when entering Quick Edit (Crop / Paint / Blur)
  useEffect(() => {
    if (!isEditingMode || !sourceFile || sourceImageData) return;
    let cancelled = false;
    void decodeFileToImageData(sourceFile)
      .then((decoded) => {
        if (!cancelled) {
          setSourceImageData(decoded.imageData);
        }
      })
      .catch(() => {
        // QuickEditCanvas handles missing sourceImageData gracefully.
      });
    return () => {
      cancelled = true;
    };
  }, [isEditingMode, sourceFile, sourceImageData]);

  useEffect(() => {
    const file =
      consumePendingOptimizeFile?.() ??
      consumePendingToolFile("single-processor");
    if (file) void attachSingleFile(file);
  }, [consumePendingOptimizeFile]);

  useEffect(() => {
    const importUrl = consumePendingImportUrl?.();
    if (importUrl) void importFromImageUrls([importUrl]);
  }, [consumePendingImportUrl]);

  useEffect(() => {
    if (!sourceFile || !resultBlob || !resultOutputExtension) {
      setResultFileName("");
      return;
    }
    const smartName = buildSmartOutputFileName({
      pattern: fileNamePattern,
      originalFileName: sourceFile.name,
      outputExtension: resultOutputExtension,
      index: 1,
      totalFiles: 1,
      dimensions: resultNameDimensions,
      now: new Date(),
    });
    setResultFileName(
      resultOutputExtension === "zip"
        ? smartName || "favicon_kit.zip"
        : smartName ||
            toOutputFilenameWithExtension(
              sourceFile.name,
              resultOutputExtension,
            ),
    );
  }, [
    fileNamePattern,
    resultBlob,
    resultNameDimensions,
    resultOutputExtension,
    sourceFile,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => {
      setShowImpactChip(window.innerWidth < IMPACT_CHIP_BREAKPOINT_PX);
      setStackStatsCards(window.innerWidth < STATS_ROW_BREAKPOINT_PX);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    if (!sourceFile) {
      activeAbortControllerRef.current?.abort();
      activeAbortControllerRef.current = null;
      setIsProcessing(false);
      return;
    }
    if (isEditingMode) {
      activeAbortControllerRef.current?.abort();
      activeAbortControllerRef.current = null;
      setIsProcessing(false);
      return;
    }
    const currentSequence = ++requestSequenceRef.current;
    activeAbortControllerRef.current?.abort();
    const abortController = new AbortController();
    activeAbortControllerRef.current = abortController;
    setIsProcessing(true);
    setErrorText(null);
    setProcessTime(null);

    const timer = setTimeout(() => {
      if (!isMountedRef.current || abortController.signal.aborted) {
        return;
      }
      const start = performance.now();
      void (async () => {
        const watermarkContext = await prepareWatermarkExecutionContext(watermark);
        try {
          if (abortController.signal.aborted) {
            return;
          }
          const result = await executeProcessorItem({
            sourceFile,
            config: effectiveConfig,
            watermark,
            watermarkContext,
            stripExif,
            fileNamePattern: fileNamePatternRef.current,
            itemIndex: 1,
            totalFiles: 1,
            requireDimensions: true,
            quickEdit: {
              present: quickEditPresent,
              sourceMeta,
            },
            executionContext: {
              mode: "single",
              fileCount: 1,
              isLivePreview: true,
              widthHint: sourceMeta?.width,
              heightHint: sourceMeta?.height,
            },
            signal: abortController.signal,
          });
          if (
            !isMountedRef.current ||
            abortController.signal.aborted ||
            requestSequenceRef.current !== currentSequence
          ) {
            return;
          }

          if (
            result.quickEditWidth &&
            result.quickEditHeight &&
            result.quickEditWidth > 0 &&
            result.quickEditHeight > 0 &&
            (lastSyncedDimsRef.current?.width !== result.quickEditWidth ||
              lastSyncedDimsRef.current?.height !== result.quickEditHeight)
          ) {
            lastSyncedDimsRef.current = {
              width: result.quickEditWidth,
              height: result.quickEditHeight,
            };
            syncResizeToSource(result.quickEditWidth, result.quickEditHeight, "single");
          }

          setCompareSourceBlob(result.compareSourceBlob);
          setCompareSourceDims(
            result.compareSourceBlob &&
              result.quickEditWidth &&
              result.quickEditHeight
              ? toImageMeta(result.quickEditWidth, result.quickEditHeight)
              : null,
          );
          setResultBlob(result.outputBlob);
          setResultOutputExtension(result.outputExtension);
          setResultNameDimensions(result.dimensions);
          setResultFileName(result.outputFileName);
          if (result.outputBlob.type.startsWith("image/") && result.dimensions) {
            setResultMeta(toImageMeta(result.dimensions.width, result.dimensions.height));
          } else {
            setResultMeta(null);
          }
          setProcessTime((performance.now() - start) / 1000);
        } catch (error) {
          if (
            !isMountedRef.current ||
            abortController.signal.aborted ||
            (error as { name?: string })?.name === "AbortError" ||
            requestSequenceRef.current !== currentSequence
          ) {
            return;
          }
          setResultBlob(null);
          setResultMeta(null);
          setResultOutputExtension(null);
          setResultNameDimensions(null);
          setResultFileName("");
          setErrorText(toUserFacingConversionError(error, t("processError")));
        } finally {
          watermarkContext.dispose();
          if (activeAbortControllerRef.current === abortController) {
            activeAbortControllerRef.current = null;
          }
          if (isMountedRef.current && requestSequenceRef.current === currentSequence) {
            setIsProcessing(false);
          }
        }
      })();
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      abortController.abort();
      if (activeAbortControllerRef.current === abortController) {
        activeAbortControllerRef.current = null;
      }
    };
  }, [
    effectiveConfig,
    isEditingMode,
    quickEditPresent,
    sourceFile,
    sourceMeta,
    stripExif,
    syncResizeToSource,
    t,
    watermark,
  ]);

  const sourceBytes = sourceFile?.size || 0;
  const resultBytes = resultBlob?.size || 0;
  const delta = describeDeltaRatio(sourceBytes, resultBytes);
  const sourceDimensionLabel = sourceMeta
    ? `${sourceMeta.width} x ${sourceMeta.height}`
    : "-";
  const resultDimensionLabel = resultMeta
    ? `${resultMeta.width} x ${resultMeta.height}`
    : isProcessing
      ? t("processing")
      : "-";

  const previewSourceA = useMemo<PreviewSource | null>(() => {
    const activeBlob = compareSourceBlob ?? sourceFile;
    if (!activeBlob || !sourceFile) return null;
    return {
      kind: "blob",
      blob: activeBlob,
      fileNameHint: sourceFile.name,
      width: compareSourceDims?.width ?? sourceMeta?.width,
      height: compareSourceDims?.height ?? sourceMeta?.height,
    };
  }, [
    compareSourceBlob,
    compareSourceDims?.height,
    compareSourceDims?.width,
    sourceFile,
    sourceMeta?.width,
    sourceMeta?.height,
  ]);

  const previewSourceB = useMemo<PreviewSource | null>(() => {
    if (!resultBlob || !sourceFile) return null;
    if (!resultBlob.type.startsWith("image/")) return null;
    const ext = resultOutputExtension ?? effectiveConfig.format;
    return {
      kind: "blob",
      blob: resultBlob,
      fileNameHint: `${sourceFile.name}.${ext}`,
      width: resultMeta?.width,
      height: resultMeta?.height,
    };
  }, [
    resultBlob,
    sourceFile,
    resultOutputExtension,
    effectiveConfig.format,
    resultMeta?.width,
    resultMeta?.height,
  ]);

  if (!sourceFile) {
    return (
      <div className="p-0">
        <EmptyDropCard
          icon={
            <ImagePlus
              size={28}
              className="text-sky-500/80 dark:text-sky-400"
            />
          }
          title={t("dropZonePlaceholder")}
          subtitle={t("dropZoneSubtitle")}
          onDropFiles={onAppendFiles}
          fileInput={{
            accept: COMMON_IMAGE_ACCEPT,
            onInputFiles: onAppendFiles,
          }}
          onProcessUrls={importFromImageUrls}
          onPasteFiles={(files) => {
            if (files[0]) void attachSingleFile(files[0]);
          }}
          allowMultipleUrls={false}
        />
      </div>
    );
  }

  return (
    <WorkspaceCanvasLayout
      header={
        <div className="p-0">
          <div className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <Heading className="truncate text-base">
                      {sourceFile.name}
                    </Heading>
                    {showImpactChip && (
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-sm font-semibold tabular-nums ${
                          resultBlob
                            ? `${delta.className} border-current/25`
                            : "text-slate-500 border-slate-300 dark:text-slate-400 dark:border-slate-700"
                        }`}
                      >
                        {resultBlob ? delta.label : "-"}
                      </span>
                    )}
                  </div>
                  <MutedText className="text-xs">
                    {isProcessing ? (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">
                        {t("processing")}
                      </span>
                    ) : resultBlob && processTime !== null ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {t("processingComplete", {
                          time: processTime.toFixed(2),
                        })}
                      </span>
                    ) : (
                      t("livePreviewNotice", { time: PREVIEW_DEBOUNCE_MS })
                    )}
                  </MutedText>
                </div>
                <div className="flex flex-row items-center gap-2 shrink-0">
                  <Button variant="secondary" onClick={clearAll} type="button">
                    {t("clear")}
                  </Button>
                  <Button
                    disabled={
                      !sourceFile ||
                      isProcessing ||
                      (!isEditingMode && (!resultBlob || !resultFileName))
                    }
                    onClick={async () => {
                      if (!sourceFile || isProcessing) return;

                      const inputValue = await promptRenameInput(fileNamePattern, {
                        confirmLabel: t("download"),
                      });
                      if (inputValue === null) return;

                      let blobToSave = resultBlob;
                      let extToSave = resultOutputExtension;
                      let dimsToSave = resultNameDimensions;

                      if (isEditingMode || !blobToSave || !extToSave) {
                        setIsProcessing(true);
                        setErrorText(null);
                        const watermarkContext = await prepareWatermarkExecutionContext(watermark);
                        try {
                          const processed = await executeProcessorItem({
                            sourceFile,
                            config: effectiveConfig,
                            watermark,
                            watermarkContext,
                            stripExif,
                            fileNamePattern,
                            itemIndex: 1,
                            totalFiles: 1,
                            inputValue,
                            requireDimensions: true,
                            quickEdit: {
                              present: quickEditPresent,
                              sourceMeta,
                            },
                            executionContext: {
                              mode: "single",
                              fileCount: 1,
                              isLivePreview: false,
                              widthHint: sourceMeta?.width,
                              heightHint: sourceMeta?.height,
                            },
                          });
                          blobToSave = processed.outputBlob;
                          extToSave = processed.outputExtension;
                          dimsToSave = processed.dimensions;
                        } catch (error) {
                          setErrorText(
                            toUserFacingConversionError(error, t("processError")),
                          );
                          return;
                        } finally {
                          watermarkContext.dispose();
                          if (isMountedRef.current) {
                            setIsProcessing(false);
                          }
                        }
                      }

                      if (!blobToSave || !extToSave) return;

                      const smartName = buildSmartOutputFileName({
                        pattern: fileNamePattern,
                        originalFileName: sourceFile.name,
                        outputExtension: extToSave,
                        index: 1,
                        totalFiles: 1,
                        dimensions: dimsToSave,
                        now: new Date(),
                        input: inputValue,
                      });
                      const finalFileName =
                        extToSave === "zip"
                          ? smartName || "favicon_kit.zip"
                          : smartName ||
                            toOutputFilenameWithExtension(
                              sourceFile.name,
                              extToSave,
                            );
                      await downloadWithFilename(blobToSave, finalFileName);
                    }}
                    type="button"
                    variant="primary"
                  >
                    {t("download")}
                  </Button>
                </div>
              </div>
              <div
                className={`flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50 ${stackStatsCards ? "flex-col divide-y divide-slate-200" : "flex-row divide-x divide-slate-200"}`}
              >
                <div
                  className={`flex w-full flex-1 flex-col p-4 transition-colors hover:bg-white dark:hover:bg-slate-900 ${stackStatsCards ? "items-center text-center" : "items-start text-left"}`}
                >
                  <div className="mb-1 flex items-center gap-1.5">
                    <div className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t("original")}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black tracking-tight text-slate-900 tabular-nums dark:text-white">
                      {formatBytes(sourceBytes)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium leading-none text-slate-500 dark:text-slate-500">
                    <span className="rounded bg-slate-200/50 px-1 uppercase dark:bg-slate-800">
                      {sourceDimensionLabel}
                    </span>
                    <span className="rounded bg-slate-200/50 px-1 opacity-70 dark:bg-slate-800">
                      {sourceMeta?.ratioLabel || "-"}
                    </span>
                  </div>
                </div>
                <div
                  className={`flex w-full flex-1 flex-col p-4 transition-colors hover:bg-white dark:hover:bg-slate-900 ${stackStatsCards ? "items-center text-center border-t" : "items-start text-left border-t-0"}`}
                >
                  <div className="mb-1 flex items-center gap-1.5">
                    <div
                      className={`h-1.5 w-1.5 rounded-full ${isProcessing ? "animate-pulse bg-amber-400" : "bg-sky-500"}`}
                    />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t("result")}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black tracking-tight text-slate-900 tabular-nums dark:text-white">
                      {resultBlob ? (
                        formatBytes(resultBytes)
                      ) : isProcessing ? (
                        <span className="animate-pulse">...</span>
                      ) : (
                        "-"
                      )}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium leading-none text-slate-500 dark:text-slate-500">
                    <span className="rounded bg-slate-200/50 px-1 uppercase dark:bg-slate-800">
                      {resultDimensionLabel}
                    </span>
                    <span className="rounded bg-slate-200/50 px-1 opacity-70 dark:bg-slate-800">
                      {resultMeta?.ratioLabel || "-"}
                    </span>
                  </div>
                </div>
                <div
                  className={`w-full min-w-[120px] flex-1 flex-col items-center justify-center bg-white/50 p-4 text-center dark:bg-slate-900/30 ${
                    stackStatsCards ? "border-t" : "border-t-0"
                  } ${showImpactChip ? "hidden" : "flex"}`}
                >
                  <span className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t("impact")}
                  </span>
                  <div
                    className={`text-2xl font-black tracking-tight tabular-nums ${delta.className}`}
                  >
                    {resultBlob ? delta.label : "-"}
                  </div>
                </div>
              </div>
              {errorText ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
                  {errorText}
                </div>
              ) : null}
            </div>
          </div>
      }
      toolbar={
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <SegmentedControl
            ariaLabel={t("quickEdit.modeBarLabel")}
            value={workspaceMode}
            onChange={setWorkspaceMode}
            options={[
              {
                value: "split",
                label: t("quickEdit.modeSlider"),
                icon: <Columns size={13} />,
              },
              {
                value: "side_by_side",
                label: t("quickEdit.modeSideBySide"),
                icon: <LayoutGrid size={13} />,
              },
              {
                value: "crop",
                label: t("quickEdit.modeCrop"),
                icon: (
                  <span className="relative inline-flex items-center">
                    <Crop size={13} />
                    {hasCropOrTransformEdits(quickEditPresent) ? (
                      <span className=" -right-1 -top-1 absolute h-1.5 w-1.5 rounded-full bg-sky-500" />
                    ) : null}
                  </span>
                ),
              },
              {
                value: "paint",
                label: t("quickEdit.modePaint"),
                icon: (
                  <span className="relative inline-flex items-center">
                    <Paintbrush size={13} />
                    {hasPaintOperations(quickEditPresent) ? (
                      <span className=" -right-1 -top-1 absolute h-1.5 w-1.5 rounded-full bg-sky-500" />
                    ) : null}
                  </span>
                ),
              },
              {
                value: "blur",
                label: t("quickEdit.modeBlur"),
                icon: (
                  <span className="relative inline-flex items-center">
                    <EyeOff size={13} />
                    {hasRedactOperations(quickEditPresent) ? (
                      <span className=" -right-1 -top-1 absolute h-1.5 w-1.5 rounded-full bg-sky-500" />
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        </div>
      }
    >
      {isEditingMode ? (
        <QuickEditCanvas
          className="flex-1 min-h-[320px]"
          sourceImageData={sourceImageData}
          zoom={zoom}
          panX={panX}
          panY={panY}
          onZoomChange={setZoom}
          onPanChange={(x, y) => {
            setPanX(x);
            setPanY(y);
          }}
        />
      ) : (
        <PixelCompareWorkspace
          className="flex-1 min-h-[320px]"
          mode={workspaceMode}
          sourceA={previewSourceA}
          sourceB={previewSourceB}
          labelA={t("original")}
          labelB={t("result")}
          splitPosition={splitPosition}
          onSplitChange={setSplitPosition}
          zoom={zoom}
          panX={panX}
          panY={panY}
          onZoomChange={setZoom}
          onPanChange={(x, y) => {
            setPanX(x);
            setPanY(y);
          }}
          isProcessing={isProcessing}
          emptyFallback={<MutedText>{t("previewUnavailable")}</MutedText>}
        />
      )}
    </WorkspaceCanvasLayout>
  );
}
