import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@imify/i18n";
import { mapQuickExportToEngineConfig } from "@imify/core";
import { saveBlobFile } from "@imify/core/download-utils";
import type {
  SplitterExportSettings,
  SplitterSplitSettings,
} from "@imify/core/splitter";
import type { ImageFormat } from "@imify/core/types";
import {
  exportSplitBatch,
  isSplitterAbortError,
  type SplitterExportDownloadMode,
} from "@imify/engine/splitter";
import { confirmBatchDownload, promptRenameInput, toast } from "@imify/stores";
import type { BatchConcurrencyPreference } from "../../processor/performance-preferences";
import type { ExportSplitMode } from "../../shared/export-split-button";
import type { SplitterImageItem } from "./use-splitter-queue";

const ONE_BY_ONE_DOWNLOAD_DELAY_MS = 80;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function useSplitterExport(args: {
  images: SplitterImageItem[];
  splitSettings: SplitterSplitSettings;
  exportSettings: SplitterExportSettings;
  estimatedExportFileCount: number;
  batchConcurrency?: BatchConcurrencyPreference;
  onWarning?: (warning: string) => void;
}) {
  const {
    images,
    splitSettings,
    exportSettings,
    estimatedExportFileCount,
    batchConcurrency = "auto",
    onWarning,
  } = args;
  const { t } = useTranslation("splitter");

  const [isExporting, setIsExporting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const cancelExport = useCallback(() => {
    if (!abortControllerRef.current) {
      return;
    }
    abortControllerRef.current.abort();
  }, []);

  const runExport = useCallback(
    async (downloadMode: SplitterExportDownloadMode, inputValue?: string) => {
      if (images.length === 0 || isExporting) {
        return;
      }

      if (downloadMode === "one_by_one" || downloadMode === "individual_pdf") {
        const confirmed = await confirmBatchDownload(estimatedExportFileCount);
        if (!confirmed) {
          return;
        }
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsExporting(true);
      setErrorText(null);

      const toastId = `splitter_export_${Date.now()}`;
      const isPdfMode =
        downloadMode === "pdf" || downloadMode === "individual_pdf";
      const targetFormat: ImageFormat = isPdfMode
        ? "pdf"
        : (mapQuickExportToEngineConfig(exportSettings.format)
            .targetFormat as ImageFormat);

      toast.progress({
        id: toastId,
        fileName: "Split export",
        targetFormat,
        status: "processing",
        percent: 2,
        message: "Preparing split export...",
      });

      try {
        const result = await exportSplitBatch({
          items: images.map((item) => ({ id: item.id, file: item.file })),
          splitSettings,
          quickExportFormat: exportSettings.format,
          fileNamePattern: exportSettings.fileNamePattern,
          customInput: inputValue,
          downloadMode,
          batchConcurrency,
          signal: controller.signal,
          onWarning,
          onProgress: (payload) => {
            const message =
              payload.phase === "packaging"
                ? downloadMode === "pdf"
                  ? "Packaging PDF..."
                  : "Packaging ZIP..."
                : payload.phase === "encoding"
                  ? `Encoding ${payload.fileName}: ${payload.completedSlices}/${payload.totalSlices}`
                  : `Splitting ${payload.fileName} (${payload.imageIndex + 1}/${payload.imageCount})...`;

            toast.progress({
              id: toastId,
              fileName: "Split export",
              targetFormat,
              status: "processing",
              percent: payload.percent,
              message,
            });
          },
          onSliceReady:
            downloadMode === "one_by_one" || downloadMode === "individual_pdf"
              ? async (sliceFile) => {
                  await saveBlobFile(sliceFile.blob, sliceFile.name);
                  await delay(ONE_BY_ONE_DOWNLOAD_DELAY_MS);
                }
              : undefined,
        });

        if (downloadMode === "zip" && result.zipBlob) {
          toast.progress({
            id: toastId,
            fileName: "Split export",
            targetFormat,
            status: "processing",
            percent: 98,
            message: "Saving ZIP archive...",
          });
          await saveBlobFile(result.zipBlob, `splitter-${Date.now()}.zip`);
        } else if (downloadMode === "pdf" && result.pdfBlob) {
          toast.progress({
            id: toastId,
            fileName: "Split export",
            targetFormat,
            status: "processing",
            percent: 98,
            message: "Saving PDF...",
          });
          await saveBlobFile(result.pdfBlob, `splitter-${Date.now()}.pdf`);
        }

        toast.progress({
          id: toastId,
          fileName: "Split export complete",
          targetFormat,
          status: "success",
          percent: 100,
          message: `Export finished: ${result.totalFiles} files.`,
        });
      } catch (error) {
        if (isSplitterAbortError(error) || controller.signal.aborted) {
          toast.dismiss(toastId);
          toast.warning(
            t("exportCancelled", "Export cancelled."),
          );
          return;
        }

        const message =
          error instanceof Error && error.message.trim()
            ? error.message
            : "Unable to export split images.";
        setErrorText(message);
        toast.progress({
          id: toastId,
          fileName: "Split export failed",
          targetFormat,
          status: "error",
          percent: 100,
          message,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsExporting(false);
      }
    },
    [
      batchConcurrency,
      estimatedExportFileCount,
      exportSettings.fileNamePattern,
      exportSettings.format,
      images,
      isExporting,
      onWarning,
      splitSettings,
      t,
    ],
  );

  const handleExportAction = useCallback(
    async (mode: ExportSplitMode) => {
      if (
        mode === "zip" ||
        mode === "one_by_one" ||
        mode === "pdf" ||
        mode === "individual_pdf"
      ) {
        const customInput = await promptRenameInput(
          exportSettings.fileNamePattern,
        );
        if (customInput === null) {
          return;
        }
        void runExport(mode, customInput);
      }
    },
    [exportSettings.fileNamePattern, runExport],
  );

  return {
    isExporting,
    errorText,
    setErrorText,
    handleExportAction,
    cancelExport,
  };
}
