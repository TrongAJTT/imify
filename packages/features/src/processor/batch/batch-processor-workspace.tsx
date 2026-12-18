import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { BodyText } from "@imify/ui";
import {
  toast,
  promptRenameInput,
  openImportProgress,
  updateImportProgress,
  closeImportProgress,
} from "@imify/stores";
import { useTranslation } from "@imify/i18n";
import { canSaveToDirectory } from "@imify/core/download-utils";
import { readImageDimensions } from "@imify/core/file-name-pattern";
import { readImageDimensionsFromHeader } from "@imify/core/image-dimensions";
import { buildResizeQuickStatsFromDimensions } from "@imify/core/resize-quick-stats";
import { fetchRemoteImagesFromUrls } from "@imify/engine/converter/remote-image-import";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { useWatermarkStore } from "@imify/stores/stores/watermark-store";
import { useClipboardImageIntake } from "../../shared/use-clipboard-image-intake";
import { buildEffectiveProcessorConfig } from "../processor-pipeline";
import { useProcessorContextConfig } from "../use-processor-context-config";
import { BatchActionBar } from "./action-bar";
import { BatchQueueGrid } from "./queue-grid";
import { BatchSummaryCard } from "./summary-card";
import { BatchUploadDropzone } from "./upload-dropzone";
import type { BatchQueueItem } from "./types";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_QUEUE_BYTES,
  formatBytes,
  runWithConcurrency,
  toMb,
} from "./utils";
import { useBatchExecution } from "./hooks/use-batch-execution";
import { useBatchExportActions } from "./hooks/use-batch-export-actions";
import type { BatchConcurrencyPreference } from "../performance-preferences";
import { isCommonImageFile, sanitizeFile } from "../../shared/image-file-utils";
import { HeroProgressCard } from "../../shared/hero-progress-card";

export interface BatchProcessorWorkspaceProps {
  batchConcurrency?: BatchConcurrencyPreference;
}

export function BatchProcessorWorkspace({
  batchConcurrency,
}: BatchProcessorWorkspaceProps = {}) {
  const { t } = useTranslation(["processor", "common"]);
  const { config: batchConfig } = useProcessorContextConfig("batch");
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
  } = batchConfig;

  const watermark = useWatermarkStore((s) => s.contextWatermarks.batch);
  const batchDirectToFolder = useBatchStore((s) => s.batchDirectToFolder);
  const batchOutputDir = useBatchStore((s) => s.batchOutputDir);
  const setBatchOutputDir = useBatchStore((s) => s.setBatchOutputDir);
  const setBatchIsRunning = useBatchStore((s) => s.setIsRunning);
  const syncResizeToSource = useBatchStore((s) => s.syncResizeToSource);
  const setResizeQuickStats = useBatchStore((s) => s.setResizeQuickStats);
  const [queue, setQueue] = useState<BatchQueueItem[]>([]);
  const [isPdfSplitOpen, setIsPdfSplitOpen] = useState(false);
  const pdfSplitRef = useRef<HTMLDivElement>(null);
  const firstQueueItem = queue[0];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const effectiveConfig = useMemo(
    () =>
      buildEffectiveProcessorConfig("batch", {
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
  const {
    isRunning,
    paused,
    cancelRequested,
    summary,
    executionProgress,
    runBatch,
    requestCancel,
    togglePause,
    clearSummary,
  } = useBatchExecution({
    queue,
    setQueue,
    config: effectiveConfig,
    batchConcurrency,
    stripExif,
    fileNamePattern,
    watermark,
    directToFolder: {
      enabled: batchDirectToFolder && canSaveToDirectory(),
      outputDir: batchOutputDir,
      onDirectorySelected: setBatchOutputDir,
    },
  });
  const {
    isExporting,
    activeExportAction,
    downloadIndividually,
    saveToFolder,
    downloadAsZip,
    mergeIntoPdf,
    downloadIndividualPdfs,
  } = useBatchExportActions({
    queue,
    config: effectiveConfig,
    onClosePdfSplit: () => setIsPdfSplitOpen(false),
  });
  useEffect(() => {
    setBatchIsRunning(isRunning);
  }, [isRunning, setBatchIsRunning]);
  useEffect(
    () => () => {
      setBatchIsRunning(false);
    },
    [setBatchIsRunning],
  );
  useEffect(() => {
    if (queue.length === 0 && summary) {
      clearSummary();
    }
  }, [clearSummary, queue.length, summary]);
  useEffect(() => {
    if (!isPdfSplitOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        pdfSplitRef.current &&
        !pdfSplitRef.current.contains(event.target as Node)
      )
        setIsPdfSplitOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [isPdfSplitOpen]);
  useEffect(() => {
    if (!firstQueueItem) return;
    let active = true;
    void (async () => {
      const dimensions = await readImageDimensions(firstQueueItem.file);
      if (!dimensions || !active) return;
      syncResizeToSource(dimensions.width, dimensions.height, "batch");
    })();
    return () => {
      active = false;
    };
  }, [firstQueueItem?.file, firstQueueItem?.id, syncResizeToSource]);
  useEffect(() => {
    setResizeQuickStats(
      buildResizeQuickStatsFromDimensions(
        queue.map((item) => ({
          width: item.sourceWidth,
          height: item.sourceHeight,
        })),
      ),
    );
  }, [queue, setResizeQuickStats]);
  useEffect(
    () => () => {
      setResizeQuickStats({
        width: null,
        height: null,
        shortest: null,
        longest: null,
      });
    },
    [setResizeQuickStats],
  );
  const removeItem = (id: string) =>
    setQueue((current) => current.filter((item) => item.id !== id));
  const appendImageFiles = async (inputFiles: File[]) => {
    if (!inputFiles.length) return;

    const imageFiles = inputFiles.filter((file) => isCommonImageFile(file));
    if (!imageFiles.length) return;

    let processedCount = 0;
    openImportProgress({ totalCount: imageFiles.length });

    try {
      const sanitizedFiles = await runWithConcurrency(
        imageFiles,
        4,
        async (file) => {
          const sanitized = await sanitizeFile(file);
          processedCount++;
          updateImportProgress(processedCount, imageFiles.length, file.name);
          return sanitized;
        },
      );

      const headerDims = await runWithConcurrency(
        sanitizedFiles,
        8,
        async (file) => readImageDimensionsFromHeader(file),
      );

      const nextItems: BatchQueueItem[] = sanitizedFiles.map((file, index) => {
        const dims = headerDims[index];
        return {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          sourceWidth: dims?.width,
          sourceHeight: dims?.height,
          status: file.size > MAX_FILE_SIZE_BYTES ? "error" : "queued",
          percent: file.size > MAX_FILE_SIZE_BYTES ? 100 : 0,
          message:
            file.size > MAX_FILE_SIZE_BYTES
              ? t("batchSkippedFileTooLarge", {
                  maxMb: Math.round(MAX_FILE_SIZE_BYTES / 1024 / 1024),
                })
              : undefined,
        };
      });

      if (!nextItems.length) return;
      setQueue((current) => [...current, ...nextItems]);

      toast.success(t("batchImportedFiles", { count: nextItems.length }));

      const unresolvedItems = nextItems.filter(
        (item) => !item.sourceWidth || !item.sourceHeight,
      );
      if (unresolvedItems.length > 0) {
        void runWithConcurrency(unresolvedItems, 4, async (item) => ({
          id: item.id,
          dimensions: await readImageDimensions(item.file),
        })).then((dimensionResults) => {
          const dimensionMap = new Map(
            dimensionResults.map((entry) => [entry.id, entry.dimensions]),
          );
          setQueue((currentQueue) =>
            currentQueue.map((queueItem) => {
              const matchedDims = dimensionMap.get(queueItem.id);
              if (!matchedDims) {
                return queueItem;
              }
              return {
                ...queueItem,
                sourceWidth: matchedDims.width,
                sourceHeight: matchedDims.height,
              };
            }),
          );
        });
      }
    } finally {
      closeImportProgress();
    }
  };

  const importFromImageUrls = async (urls: string[]) => {
    if (!urls.length) return;
    openImportProgress({ totalCount: urls.length });
    try {
      const { files, failures } = await fetchRemoteImagesFromUrls(urls);
      if (files.length) {
        await appendImageFiles(files);
      }
      if (files.length && !failures.length) {
        toast.success(t("batchImportedUrls", { count: files.length }));
      } else if (files.length && failures.length) {
        toast.warning(
          t("batchImportedUrlsPartial", {
            count: files.length,
            failed: failures.length,
          }),
        );
      } else {
        toast.error(t("batchNoValidUrls"));
      }
    } finally {
      closeImportProgress();
    }
  };

  const appendFiles = (files: FileList | null) => {
    if (files && files.length > 0) appendImageFiles(Array.from(files));
  };
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id && !isRunning) {
      setQueue((items) =>
        arrayMove(
          items,
          items.findIndex((item) => item.id === active.id),
          items.findIndex((item) => item.id === over.id),
        ),
      );
    }
  };
  useClipboardImageIntake({
    mode: "multiple",
    onImages: appendImageFiles,
    onUrls: importFromImageUrls,
  });
  const totalQueueBytes = useMemo(
    () => queue.reduce((sum, item) => sum + item.file.size, 0),
    [queue],
  );
  const queueTooLarge =
    !batchDirectToFolder && totalQueueBytes > MAX_TOTAL_QUEUE_BYTES;
  const queueStats = useMemo(
    () =>
      queue.reduce(
        (acc, item) => {
          acc[item.status] += 1;
          return acc;
        },
        { queued: 0, processing: 0, success: 0, error: 0 },
      ),
    [queue],
  );
  const successfulItems = useMemo(
    () =>
      queue.filter(
        (item) =>
          item.status === "success" &&
          item.outputFileName &&
          (item.outputBlob || item.savedPath),
      ),
    [queue],
  );
  const successfulBlobOutputs = useMemo(
    () => successfulItems.filter((item) => Boolean(item.outputBlob)),
    [successfulItems],
  );
  const supportsPdfExport = useMemo(() => {
    if (!successfulBlobOutputs.length) {
      return false;
    }
    const pdfCompatibleExts = new Set(["jpg", "jpeg", "png", "webp", "bmp"]);
    return successfulBlobOutputs.every((item) => {
      const ext =
        item.outputFileName?.split(".").pop()?.toLowerCase() ?? "";
      return pdfCompatibleExts.has(ext);
    });
  }, [successfulBlobOutputs]);
  const savedToFolderCount = useMemo(
    () =>
      successfulItems.filter((item) => !item.outputBlob && Boolean(item.savedPath))
        .length,
    [successfulItems],
  );
  const sourceTotalAfterRun = useMemo(
    () => successfulItems.reduce((sum, item) => sum + item.file.size, 0),
    [successfulItems],
  );
  const outputTotalAfterRun = useMemo(
    () =>
      successfulItems.reduce(
        (sum, item) => sum + (item.outputBytes ?? item.outputBlob?.size ?? 0),
        0,
      ),
    [successfulItems],
  );
  const reductionPercent = useMemo(() => {
    if (!sourceTotalAfterRun) return 0;
    const ratio =
      ((sourceTotalAfterRun - outputTotalAfterRun) / sourceTotalAfterRun) * 100;
    return Number.isFinite(ratio) ? ratio : 0;
  }, [sourceTotalAfterRun, outputTotalAfterRun]);
  const canRetryFailed = queueStats.error > 0 && !isRunning;
  const canRunAll =
    Boolean(effectiveConfig) && !isRunning && queueStats.queued > 0;
  const runAllLabel: "Start Batch" | "Continue Batch" =
    queueStats.processing > 0 || queueStats.success > 0 || queueStats.error > 0
      ? "Continue Batch"
      : "Start Batch";
  return (
    <div className="p-0">
      <BatchActionBar
        canRetryFailed={canRetryFailed}
        canRunAll={canRunAll}
        cancelRequested={cancelRequested}
        isRunning={isRunning}
        onCancel={requestCancel}
        onClear={() => {
          setQueue([]);
          clearSummary();
        }}
        onRunAll={async (mode = "all") => {
          const customInput = await promptRenameInput(fileNamePattern, {
            confirmLabel: t("startBatch"),
          });
          if (customInput === null) return;
          void runBatch(mode, customInput);
        }}
        onRunFailed={async () => {
          const customInput = await promptRenameInput(fileNamePattern, {
            confirmLabel: t("retryFailed"),
          });
          if (customInput === null) return;
          void runBatch("failed", customInput);
        }}
        onTogglePause={togglePause}
        paused={paused}
        queueHasItems={queue.length > 0}
        queueStats={queueStats}
        runAllLabel={runAllLabel}
      />
      {cancelRequested ? (
        <BodyText className="mt-3 text-amber-700 dark:text-amber-400">
          {t("batchCancelRequested")}
        </BodyText>
      ) : null}
      {paused ? (
        <BodyText className="mt-3 text-sky-700 dark:text-sky-400">
          {t("batchPausedNotice")}
        </BodyText>
      ) : null}
      {queueTooLarge ? (
        <BodyText className="mt-3 text-amber-700 dark:text-amber-400">
          {t("batchQueueTooLargeWarning", { sizeMb: toMb(totalQueueBytes) })}
        </BodyText>
      ) : null}
      {isRunning && executionProgress ? (
        <div className="mb-4">
          <HeroProgressCard
            percent={executionProgress.percent}
            current={executionProgress.current}
            total={executionProgress.total}
            badge={effectiveConfig?.format.toUpperCase()}
            concurrency={executionProgress.concurrency}
            startedAt={executionProgress.startedAt}
            statusText={
              paused
                ? t("batchPausedStatus")
                : cancelRequested
                  ? t("batchCancellingStatus")
                  : executionProgress.statusText
            }
            onCancel={requestCancel}
            cancelLabel={
              cancelRequested ? t("batchCancellingStatus") : undefined
            }
          />
        </div>
      ) : null}
      {summary && !isRunning && queue.length > 0 ? (
        <div className="mb-4">
          <BatchSummaryCard
            activeExportAction={activeExportAction}
            canSaveToFolder={canSaveToDirectory()}
            supportsPdfExport={supportsPdfExport}
            formatBytes={formatBytes}
            isExporting={isExporting}
            isPdfSplitOpen={isPdfSplitOpen}
            onDownloadAsZip={() => {
              void downloadAsZip();
            }}
            onDownloadIndividualPdfs={() => {
              void downloadIndividualPdfs();
            }}
            onDownloadIndividually={() => {
              void downloadIndividually();
            }}
            onMergeIntoPdf={() => {
              void mergeIntoPdf();
            }}
            onSaveToFolder={() => {
              void saveToFolder();
            }}
            onTogglePdfSplit={() => setIsPdfSplitOpen((current) => !current)}
            outputTotalAfterRun={outputTotalAfterRun}
            pdfSplitRef={pdfSplitRef}
            reductionPercent={reductionPercent}
            savedToFolderCount={savedToFolderCount}
            sourceTotalAfterRun={sourceTotalAfterRun}
            successfulCount={successfulBlobOutputs.length}
            summary={summary}
            targetFormat={effectiveConfig?.format || "jpg"}
          />
        </div>
      ) : null}
      {!isRunning ? (
        <BatchUploadDropzone
          onAppendFiles={appendFiles}
          onProcessUrls={importFromImageUrls}
          onPasteFiles={appendImageFiles}
        />
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
      >
        <BatchQueueGrid
          isRunning={isRunning}
          onRemoveItem={removeItem}
          queue={queue}
        />
      </DndContext>
    </div>
  );
}
