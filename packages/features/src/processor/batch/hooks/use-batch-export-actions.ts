import { useEffect, useRef, useState } from "react";
import { confirmBatchDownload, toast } from "@imify/stores";
import {
  pickSaveDirectory,
  saveBlobToDirectory,
} from "@imify/core/download-utils";
import { toUserFacingConversionError } from "@imify/core/error-utils";
import type { FormatConfig, ImageFormat } from "@imify/core/types";
import type { StreamingZipLevel } from "@imify/engine/converter/streaming-zip";
import type { BatchExportAction, BatchQueueItem } from "../types";
import { downloadWithFilename, runWithConcurrency, sleep } from "../utils";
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

function getBatchZipTimestamp(): number {
  return Math.floor(Date.now() / 1000);
}

export function resolveBatchZipLevel(format: ImageFormat): StreamingZipLevel {
  return COMPRESSED_ZIP_FORMATS.has(format) ? 0 : 6;
}

export function useBatchExportActions({
  queue,
  config,
  onClosePdfSplit,
}: {
  queue: BatchQueueItem[];
  config: FormatConfig;
  onClosePdfSplit: () => void;
}) {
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
    const confirmed = await confirmBatchDownload(successful.length);
    if (!confirmed) return;

    setIsExporting(true);
    setActiveExportAction("one_by_one");
    try {
      for (const item of successful) {
        await downloadWithFilename(
          item.outputBlob as Blob,
          item.outputFileName as string,
        );
        await sleep(120);
      }
    } catch (error) {
      toast.error(
        toUserFacingConversionError(error, "Unable to export individual files"),
      );
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  const saveToFolder = async () => {
    const successful = getSuccessfulOutputs();
    if (!successful.length || isExporting) {
      return;
    }

    const dirPath = await pickSaveDirectory();
    if (!dirPath) {
      return;
    }

    setIsExporting(true);
    setActiveExportAction("folder");
    try {
      await runWithConcurrency(successful, 4, async (item) => {
        await saveBlobToDirectory(
          dirPath,
          item.outputFileName as string,
          item.outputBlob as Blob,
        );
      });
      toast.success(`Saved ${successful.length} files to folder`);
    } catch (error) {
      toast.error(
        toUserFacingConversionError(error, "Unable to save files to folder"),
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
    try {
      await runPackagerExport({
        exportFileName,
        mode: "zip",
        zipLevel: resolveBatchZipLevel(config.format),
        entries: successful.map((item) => ({
          name: item.outputFileName as string,
          blob: item.outputBlob as Blob,
        })),
      });
    } catch (error) {
      toast.error(toUserFacingConversionError(error, "Unable to export ZIP"));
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
    onClosePdfSplit();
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
      toast.error(toUserFacingConversionError(error, "Unable to merge PDF"));
    } finally {
      setIsExporting(false);
      setActiveExportAction(null);
    }
  };

  const downloadIndividualPdfs = async () => {
    const successful = getSuccessfulOutputs();
    if (!successful.length || isExporting) return;
    setIsExporting(true);
    setActiveExportAction("individual_pdf");
    onClosePdfSplit();
    const exportFileName = `imify_batch_pdf_${getBatchZipTimestamp()}.zip`;
    try {
      await runPackagerExport({
        exportFileName,
        mode: "pdf_zip",
        zipLevel: 6,
        entries: successful.map((item, index) => ({
          name: item.outputFileName || `image_${index + 1}.jpg`,
          blob: item.outputBlob as Blob,
        })),
      });
    } catch (error) {
      toast.error(
        toUserFacingConversionError(error, "Unable to export individual PDFs"),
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
    saveToFolder,
    downloadAsZip,
    mergeIntoPdf,
    downloadIndividualPdfs,
  };
}
