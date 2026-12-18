"use client";

import React, { useState, useEffect, useMemo } from "react";
import type { PreviewSource } from "@imify/engine/preview";
import { Button } from "@imify/ui";
import { useBackgroundRemoverStore, promptRenameInput, toast } from "@imify/stores";
import { BACKGROUND_REMOVAL_MODELS } from "./models";
import { ModelDownloadDialog } from "./model-download-dialog";
import { PixelCompareWorkspace } from "../diffchecker/pixel-compare-workspace";
import { CompareViewModeToolbar } from "../shared/compare-view-mode-toolbar";
import { WorkspaceCanvasLayout } from "../workspace-shell/workspace-canvas-layout";
import type {
  ConversionProgressPayload,
  FormatConfig,
} from "@imify/core/types";
import { convertImage } from "@imify/engine/converter";
import {
  downloadWithFilename,
  formatBytes,
} from "../processor/processor-utils";
import { mapQuickExportToEngineConfig } from "@imify/core";
import { buildSmartOutputFileName } from "@imify/core/file-name-pattern";
import { useTranslation } from "@imify/i18n";

interface BackgroundRemoverWorkspaceProps {
  sourceFile: File;
  sourceImageData: ImageData;
  resultImageData: ImageData | null;
  isProcessing: boolean;
  progressPayload: ConversionProgressPayload | null;
  onClear: () => void;
  onStartProcessing: () => void;
  modelId: string;
}

export function BackgroundRemoverWorkspace({
  sourceFile,
  sourceImageData,
  resultImageData,
  isProcessing,
  progressPayload,
  onClear,
  onStartProcessing,
  modelId,
}: BackgroundRemoverWorkspaceProps) {
  const { t } = useTranslation("backgroundRemover");
  const { variantId, setVariantId } = useBackgroundRemoverStore();
  const [viewMode, setViewMode] = useState<"split" | "side_by_side">("split");
  const [splitPosition, setSplitPosition] = useState(50);
  const [zoom, setZoom] = useState(100);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [isDownloadDialogOpen, setIsDownloadDialogOpen] = useState(false);
  const [hasAgreedToDownload, setHasAgreedToDownload] = useState(false);
  const [processTime, setProcessTime] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [resultBlobSize, setResultBlobSize] = useState<number | null>(null);
  const [isEncodingPreview, setIsEncodingPreview] = useState(false);

  const { exportFormat, fileNamePattern, outputFormat, backgroundColor } =
    useBackgroundRemoverStore();

  // Memoize source blob URL to prevent creating a new one on every render
  const sourceFileUrl = React.useMemo(() => {
    if (!sourceFile) return "";
    return URL.createObjectURL(sourceFile);
  }, [sourceFile]);

  // Cleanup blob URL when component unmounts or sourceFile changes
  useEffect(() => {
    const previewSourceA = useMemo<PreviewSource>(
    () => ({
      kind: "blob",
      blob: sourceFile,
      fileNameHint: sourceFile.name,
      width: sourceImageData.width,
      height: sourceImageData.height,
    }),
    [sourceFile, sourceImageData.width, sourceImageData.height],
  );

  const previewSourceB = useMemo<PreviewSource | null>(
    () =>
      resultImageData
        ? { kind: "image-data", imageData: resultImageData }
        : null,
    [resultImageData],
  );

  return () => {
      if (sourceFileUrl) URL.revokeObjectURL(sourceFileUrl);
    };
  }, [sourceFileUrl]);

  // Check if current model + variant is cached
  useEffect(() => {
    const checkModel = async () => {
      if (typeof window === "undefined") return;

      const selectedModel = BACKGROUND_REMOVAL_MODELS.find(
        (m) => m.id === modelId,
      );
      if (!selectedModel) return;

      const variant =
        selectedModel.variants.find((v) => v.id === variantId) ??
        selectedModel.variants[0];

      try {
        const cache = await caches.open("transformers-cache");
        const keys = await cache.keys();

        const isCached = keys.some((request) => {
          const url = request.url.toLowerCase();

          // Must match the model ID and be an ONNX weight file
          const modelMatch = url.includes(modelId.toLowerCase());
          const isWeightFile = url.endsWith(".onnx") || url.includes(".onnx?");

          if (!modelMatch || !isWeightFile) return false;

          if (variant.quantized) {
            return url.includes("quantized");
          } else if (variant.dtype === "fp16") {
            return url.includes("fp16");
          } else {
            // Full precision: should NOT contain quantized or fp16 in the filename
            return !url.includes("quantized") && !url.includes("fp16");
          }
        });

        setHasAgreedToDownload(isCached);
      } catch (e) {
        setHasAgreedToDownload(false);
      }
    };
    checkModel();
  }, [modelId, variantId]);

  const selectedModel =
    BACKGROUND_REMOVAL_MODELS.find((m) => m.id === modelId) ??
    BACKGROUND_REMOVAL_MODELS[0];

  // Timer logic for processing feedback
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isProcessing) {
      const start = performance.now();
      setStartTime(start);
      setProcessTime(null);
      setTimerSeconds(0);
      interval = setInterval(() => {
        setTimerSeconds((performance.now() - start) / 1000);
      }, 100);
    } else if (startTime !== null) {
      const end = performance.now();
      setProcessTime((end - startTime) / 1000);
      setStartTime(null);
    }
    const previewSourceA = useMemo<PreviewSource>(
    () => ({
      kind: "blob",
      blob: sourceFile,
      fileNameHint: sourceFile.name,
      width: sourceImageData.width,
      height: sourceImageData.height,
    }),
    [sourceFile, sourceImageData.width, sourceImageData.height],
  );

  const previewSourceB = useMemo<PreviewSource | null>(
    () =>
      resultImageData
        ? { kind: "image-data", imageData: resultImageData }
        : null,
    [resultImageData],
  );

  return () => clearInterval(interval);
  }, [isProcessing]);

  // Background encoding to get file size and delta
  useEffect(() => {
    let isAborted = false;
    let debounceTimer: NodeJS.Timeout;

    const encodePreview = async () => {
      if (!resultImageData || isProcessing) {
        setResultBlobSize(null);
        return;
      }

      setIsEncodingPreview(true);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = resultImageData.width;
        canvas.height = resultImageData.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const imageBitmap = await createImageBitmap(resultImageData);
        if (outputFormat === "color") {
          ctx.fillStyle = backgroundColor;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(imageBitmap, 0, 0);

        if (isAborted) return;

        const { targetFormat, quality, codecOptions } =
          mapQuickExportToEngineConfig(exportFormat);

        // OPTIMIZATION: If we just need the size for preview, and target is WebP or JPEG,
        // use the browser's native fast encoder instead of the WASM worker.
        if (targetFormat === "webp" || targetFormat === "jpg") {
          const mime = targetFormat === "webp" ? "image/webp" : "image/jpeg";
          const nativeBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, mime, quality / 100),
          );
          if (isAborted) return;
          if (nativeBlob) {
            setResultBlobSize(nativeBlob.size);
            return;
          }
        }

        // Fallback to worker for other formats or if native failed
        // Use a faster intermediate format (webp if supported, otherwise jpeg) instead of PNG
        const intermediateMime = "image/webp";
        const sourceBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, intermediateMime, 0.9),
        );

        if (isAborted || !sourceBlob) return;

        const config: FormatConfig = {
          id: "bg-remover",
          name: "Background Remover",
          format: targetFormat as any,
          enabled: true,
          quality,
          resize: { mode: "inherit" },
          formatOptions: codecOptions as any,
        };

        const converted = await convertImage({
          sourceBlob,
          config,
        });

        if (isAborted) return;
        setResultBlobSize(converted.blob.size);
      } catch (error) {
        console.error("Preview encoding failed:", error);
        if (!isAborted) setResultBlobSize(null);
      } finally {
        if (!isAborted) setIsEncodingPreview(false);
      }
    };

    debounceTimer = setTimeout(() => {
      encodePreview();
    }, 500);

    const previewSourceA = useMemo<PreviewSource>(
    () => ({
      kind: "blob",
      blob: sourceFile,
      fileNameHint: sourceFile.name,
      width: sourceImageData.width,
      height: sourceImageData.height,
    }),
    [sourceFile, sourceImageData.width, sourceImageData.height],
  );

  const previewSourceB = useMemo<PreviewSource | null>(
    () =>
      resultImageData
        ? { kind: "image-data", imageData: resultImageData }
        : null,
    [resultImageData],
  );

  return () => {
      isAborted = true;
      clearTimeout(debounceTimer);
    };
  }, [
    resultImageData,
    outputFormat,
    backgroundColor,
    isProcessing,
    exportFormat,
  ]);

  const handleStartWithAgreement = () => {
    if (!hasAgreedToDownload) {
      setIsDownloadDialogOpen(true);
      return;
    }
    onStartProcessing();
  };

  const handleConfirmDownload = () => {
    setHasAgreedToDownload(true);
    setIsDownloadDialogOpen(false);
    onStartProcessing();
  };

  const executeDownloadBlobCreationAndSave = async (
    canvas: HTMLCanvasElement,
    fileName: string,
  ) => {
    const { targetFormat, quality, codecOptions } =
      mapQuickExportToEngineConfig(exportFormat);
    if (
      targetFormat === "webp" ||
      targetFormat === "jpg" ||
      targetFormat === "png"
    ) {
      const mime =
        targetFormat === "webp"
          ? "image/webp"
          : targetFormat === "jpg"
            ? "image/jpeg"
            : "image/png";

      let finalCanvas = canvas;

      if (targetFormat === "jpg" && outputFormat === "transparent") {
        const bgCanvas = document.createElement("canvas");
        bgCanvas.width = canvas.width;
        bgCanvas.height = canvas.height;
        const bgCtx = bgCanvas.getContext("2d");
        if (bgCtx) {
          bgCtx.fillStyle = "#ffffff";
          bgCtx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
          bgCtx.drawImage(canvas, 0, 0);
          finalCanvas = bgCanvas;
        }
      }

      const finalBlob = await new Promise<Blob | null>((resolve) =>
        finalCanvas.toBlob(resolve, mime, quality / 100),
      );

      if (!finalBlob) throw new Error("Failed to encode image natively");
      await downloadWithFilename(finalBlob, fileName);
    } else {
      const sourceBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.95),
      );
      if (!sourceBlob) throw new Error("Failed to create source blob");

      const config: FormatConfig = {
        id: "bg-remover",
        name: "Background Remover",
        format: targetFormat as any,
        enabled: true,
        quality,
        resize: { mode: "inherit" },
        formatOptions: codecOptions as any,
      };

      const converted = await convertImage({
        sourceBlob,
        config,
      });

      await downloadWithFilename(converted.blob, fileName);
    }
  };

  const handleDownload = async () => {
    if (!resultImageData) return;

    const inputValue = await promptRenameInput(fileNamePattern);
    if (inputValue === null) return;

    const { targetFormat } = mapQuickExportToEngineConfig(exportFormat);
    setIsDownloading(true);
    const toastId = toast.info(
      t("workspace.encodingImage"),
      t("workspace.preparingFile", {
        format: targetFormat.toUpperCase(),
      }),
      60000,
    );

    try {
      const canvas = document.createElement("canvas");
      canvas.width = resultImageData.width;
      canvas.height = resultImageData.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not get canvas context");

      const imageBitmap = await createImageBitmap(resultImageData);

      if (outputFormat === "color") {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      ctx.drawImage(imageBitmap, 0, 0);

      const extension = targetFormat === "jpg" ? "jpg" : targetFormat;

      const fileName = buildSmartOutputFileName({
        pattern: fileNamePattern,
        originalFileName: sourceFile ? sourceFile.name : "result",
        outputExtension: extension,
        index: 1,
        totalFiles: 1,
        dimensions: {
          width: resultImageData.width,
          height: resultImageData.height,
        },
        now: new Date(),
        input: inputValue,
      });

      await executeDownloadBlobCreationAndSave(canvas, fileName);
      toast.dismiss(toastId);
      toast.success(
        t("workspace.downloadReady"),
        t("workspace.imageExported"),
      );
    } catch (error) {
      console.error("Download failed:", error);
      toast.dismiss(toastId);
      toast.error(
        t("workspace.downloadFailed"),
        error instanceof Error ? error.message : t("workspace.unableEncode"),
        5000,
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const previewSourceA = useMemo<PreviewSource>(
    () => ({
      kind: "blob",
      blob: sourceFile,
      fileNameHint: sourceFile.name,
      width: sourceImageData.width,
      height: sourceImageData.height,
    }),
    [sourceFile, sourceImageData.width, sourceImageData.height],
  );

  const previewSourceB = useMemo<PreviewSource | null>(
    () =>
      resultImageData
        ? { kind: "image-data", imageData: resultImageData }
        : null,
    [resultImageData],
  );

  return (
    <WorkspaceCanvasLayout
      className="gap-4"
      canvasSlotClassName="min-h-[360px]"
      header={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
              {sourceFile.name}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isProcessing ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                {t("workspace.processingTime", {
                  time: timerSeconds.toFixed(1),
                })}
              </span>
            ) : resultImageData && processTime !== null ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium flex flex-wrap items-center gap-1.5">
                <span>
                  {t("workspace.processCompleted", {
                    time: processTime.toFixed(2),
                  })}
                </span>
                {resultBlobSize !== null && (
                  <>
                    <span className="xs:inline opacity-40">•</span>
                    <span>{formatBytes(resultBlobSize)}</span>
                    <span className="xs:inline opacity-40">•</span>
                    <span
                      className={
                        (resultBlobSize - sourceFile.size) / sourceFile.size > 0
                          ? "text-amber-600"
                          : "text-emerald-600"
                      }
                    >
                      {(
                        ((resultBlobSize - sourceFile.size) / sourceFile.size) *
                        100
                      ).toFixed(1)}
                      %
                    </span>
                  </>
                )}
                {isEncodingPreview && (
                  <span className="animate-pulse text-slate-400">...</span>
                )}
              </span>
            ) : (
              t("workspace.adjustSettingsPrompt")
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            onClick={onClear}
            className="h-9 px-4 flex-1 sm:flex-none"
          >
            {t("workspace.clear")}
          </Button>
          {resultImageData && (
            <Button
              variant="secondary"
              onClick={handleStartWithAgreement}
              disabled={isProcessing}
              className="h-9 px-4 flex-1 sm:flex-none"
            >
              {t("workspace.update")}
            </Button>
          )}
          {resultImageData ? (
            <Button
              variant="default"
              onClick={handleDownload}
              disabled={isDownloading}
              className="h-9 px-6 bg-pink-600 hover:bg-pink-700 text-white font-bold shadow-lg shadow-pink-500/20 disabled:bg-pink-400 flex-[2] sm:flex-none"
            >
              {isDownloading
                ? t("workspace.encoding")
                : t("workspace.download")}
            </Button>
          ) : (
            <Button
              variant="secondary"
              onClick={handleStartWithAgreement}
              disabled={isProcessing}
              className="h-9 px-6 bg-pink-600 hover:bg-pink-700 text-white font-bold shadow-lg shadow-pink-500/20 border-none flex-[2] sm:flex-none"
            >
              {isProcessing
                ? t("workspace.processing")
                : t("workspace.removeBackground")}
            </Button>
          )}
        </div>
      </div>
      }
      toolbar={
        resultImageData ? (
          <CompareViewModeToolbar
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            showGuide={true}
          />
        ) : undefined
      }
    >
      <div className="relative flex flex-1 min-h-0 flex-col">
        <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/20 relative">
          {resultImageData ? (
            <PixelCompareWorkspace
              className="h-full w-full"
              mode={viewMode}
              sourceA={previewSourceA}
              sourceB={previewSourceB}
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
              bgColorB={outputFormat === "color" ? backgroundColor : null}
            />
          ) : (
            <div className="h-full w-full flex items-center justify-center p-12">
              <div className="relative group max-h-full">
                <img
                  src={sourceFileUrl}
                  alt="Source"
                  className="max-h-full max-w-full object-contain rounded-lg shadow-2xl border-4 border-white dark:border-slate-800 transition-transform duration-500 group-hover:scale-[1.02]"
                />
                {isProcessing && (
                  <div className="absolute inset-0 bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-lg flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-4 border-pink-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm font-bold text-pink-600">
                      {t("workspace.processing")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ModelDownloadDialog
        isOpen={isDownloadDialogOpen}
        onClose={() => setIsDownloadDialogOpen(false)}
        onConfirm={handleConfirmDownload}
        model={selectedModel}
        variantId={variantId}
      />
    </WorkspaceCanvasLayout>
  );
}
