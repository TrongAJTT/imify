import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@imify/i18n";
import { toast } from "@imify/stores";
import { reserveUniqueFileName } from "@imify/core/file-name-pattern";
import { toUserFacingConversionError } from "@imify/core/error-utils";
import type { FormatConfig, ImageFormat } from "@imify/core/types";
import { convertImageToPdf } from "@imify/engine/converter/pdf-engine";
import type { StreamingZipLevel } from "@imify/engine/converter/streaming-zip";
import { createMultiFileExportSink } from "../../../shared/multi-file-export-sink";
import type { BatchExportAction, BatchQueueItem } from "../types";
import { downloadWithFilename, runWithConcurrency } from "../utils";
import { PackagerWorkerClient } from "../workers";
import type { PackagerInputEntry, PackagerJobMode } from "../workers";

const COMPRESSED_ZIP_FORMATS = new Set<ImageFormat>([
  "jpg",
  "webp",
  "avif",
  "jxl",
  "png",
  "ico",
]);

const COMPRESSED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "webp",
  "avif",
  "jxl",
  "png",
  "ico",
  "zip",
]);

const COMPRESSED_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/avif",
  "image/jxl",
  "image/png",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "application/zip",
]);

function getBatchZipTimestamp(): number {
  return Math.floor(Date.now() / 1000);
}

export function resolveBatchZipLevel(format: ImageFormat): StreamingZipLevel {
  return COMPRESSED_ZIP_FORMATS.has(format) ? 0 : 6;
}

export function resolveBatchZipLevelForEntries(
  entries: Array<{ name: string; blob: Blob }>,
  fallbackFormat: ImageFormat,
): StreamingZipLevel {
  if (!entries.length) {
    return resolveBatchZipLevel(fallbackFormat);
  }
  const allAlreadyCompressed = entries.every((entry) => {
    const ext = entry.name.split(".").pop()?.toLowerCase() ?? "";
    const mime = entry.blob.type.toLowerCase();
    return COMPRESSED_EXTENSIONS.has(ext) || COMPRESSED_MIMES.has(mime);
  });
  return allAlreadyCompressed ? 0 : 6;
}

function sanitizeBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.[^.]+$/, "").trim();
  return stripped.length ? stripped : "output";
}

export function useBatchExportActions({
  queue,
  config,
}: {
  queue: BatchQueueItem[];
  config: FormatConfig;
}) {
  const { t } = useTranslation("processor");
  const [isExporting, setIsExporting] = useState(false);
  const [activeExportAction, setActiveExportAction] =
    useState<BatchExportAction | null>(null);
  const packagerWorkerRef = useRef<PackagerWorkerClient | null>(null);

  useEffect(
    () => () => {
      packagerWorkerRef.current?.terminate();
      packagerWorkerRef.current = null;
    },
    [],
  );

  const getPackagerWorker = () => {
    if (!packagerWorkerRef.current) {
      packagerWorkerRef.current = new PackagerWorkerClient();
    }
    return packagerWorkerRef.current;
  };

  const getSuccessfulOutputs = () =>
    queue.filter(
      (item) =>
        item.status === "success" && item.outputBlob && item.outputFileName,
    );

  const downloadIndividually = async () => {
    const successful = getSuccessfulOutputs();
    if (!successful.length || isExporting) {
      return;
    }

    const sink = await createMultiFileExportSink({
      estimatedCount: successful.length,
      downloadDelayMs: 120,
    });
    if (!sink) return;

    const usedNames = new Set<string>();
    const targets = successful.map((item) => ({
      blob: item.outputBlob as Blob,
      fileName: reserveUniqueFileName(item.outputFileName as string, usedNames),
    }));

    setIsExporting(true);
    setActiveExportAction("one_by_one");
    try {
      if (sink.mode === "directory") {
        await runWithConcurrency(targets, 4, async (target) => {
          await sink.saveFile(target.blob, target.fileName);
        });
        toast.success(
          t("batchSavedToFolderToast", { count: targets.length }),
        );
      } else {
        for (const target of targets) {
          await sink.saveFile(target.blob, target.fileName);
        }
      }
    } catch (error) {
      toast.error(
        toUserFacingConversionError(
          error,
          sink.mode === "directory"
            ? t("batchErrors.saveToFolder")
            : t("batchErrors.exportIndividual"),
        ),
      );
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  const runPackagerExport = async (params: {
    exportFileName: string;
    mode: PackagerJobMode;
    entries: PackagerInputEntry[];
    zipLevel?: StreamingZipLevel;
  }) => {
    const result = await getPackagerWorker().run({
      mode: params.mode,
      entries: params.entries,
      exportFileName: params.exportFileName,
      zipLevel: params.zipLevel ?? 6,
    });
    await downloadWithFilename(result.outputBlob, result.outputFileName);
  };

  const downloadAsZip = async () => {
    const successful = getSuccessfulOutputs();
    if (!successful.length || isExporting) return;
    setIsExporting(true);
    setActiveExportAction("zip");
    const exportFileName = `imify_batch_${getBatchZipTimestamp()}.zip`;
    const entries = successful.map((item) => ({
      name: item.outputFileName as string,
      blob: item.outputBlob as Blob,
    }));
    try {
      await runPackagerExport({
        exportFileName,
        mode: "zip",
        zipLevel: resolveBatchZipLevelForEntries(entries, config.format),
        entries,
      });
    } catch (error) {
      toast.error(
        toUserFacingConversionError(error, t("batchErrors.exportZip")),
      );
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  const mergeIntoPdf = async () => {
    const successful = queue.filter(
      (item) => item.status === "success" && item.outputBlob,
    );
    if (!successful.length || isExporting) return;
    setIsExporting(true);
    setActiveExportAction("merge_pdf");
    const exportFileName = `imify_batch_${getBatchZipTimestamp()}.pdf`;
    try {
      await runPackagerExport({
        exportFileName,
        mode: "merge_pdf",
        entries: successful.map((item, index) => ({
          name: item.outputFileName || `page_${index + 1}.jpg`,
          blob: item.outputBlob as Blob,
        })),
      });
    } catch (error) {
      toast.error(
        toUserFacingConversionError(error, t("batchErrors.mergePdf")),
      );
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  const downloadIndividualPdfs = async () => {
    const successful = getSuccessfulOutputs();
    if (!successful.length || isExporting) return;

    const sink = await createMultiFileExportSink({
      estimatedCount: successful.length,
      downloadDelayMs: 120,
    });
    if (!sink) return;

    const usedNames = new Set<string>();
    const targets = successful.map((item, index) => {
      const baseName = sanitizeBaseName(
        item.outputFileName || `image_${index + 1}`,
      );
      return {
        blob: item.outputBlob as Blob,
        fileName: reserveUniqueFileName(`${baseName}.pdf`, usedNames),
      };
    });

    setIsExporting(true);
    setActiveExportAction("individual_pdf");
    try {
      if (sink.mode === "directory") {
        await runWithConcurrency(targets, 4, async (target) => {
          const pdfBlob = await convertImageToPdf({
            sourceBlob: target.blob,
            resize: { mode: "inherit" },
          });
          await sink.saveFile(pdfBlob, target.fileName);
        });
        toast.success(
          t("batchSavedToFolderToast", { count: targets.length }),
        );
      } else {
        for (const target of targets) {
          const pdfBlob = await convertImageToPdf({
            sourceBlob: target.blob,
            resize: { mode: "inherit" },
          });
          await sink.saveFile(pdfBlob, target.fileName);
        }
      }
    } catch (error) {
      toast.error(
        toUserFacingConversionError(
          error,
          sink.mode === "directory"
            ? t("batchErrors.saveToFolder")
            : t("batchErrors.exportIndividualPdfs"),
        ),
      );
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  return {
    isExporting,
    activeExportAction,
    downloadIndividually,
    downloadAsZip,
    mergeIntoPdf,
    downloadIndividualPdfs,
  };
}
