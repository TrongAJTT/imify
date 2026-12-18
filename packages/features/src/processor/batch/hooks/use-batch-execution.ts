import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { useTranslation } from "@imify/i18n"
import { pickSaveDirectory, saveBlobToDirectory } from "@imify/core/download-utils"
import { toUserFacingConversionError } from "@imify/core/error-utils"
import type { FormatConfig } from "@imify/core/types"
import { confirmOomWarning } from "@imify/stores"
import { canUseNativeResizer } from "@imify/engine/adaptive-router"
import {
  resolvePreferNativeConversion,
  shouldRunConversionInWorker
} from "@imify/engine/converter"
import { setConversionWorkerPoolSize, terminateConversionWorkerPool } from "@imify/engine/converter/conversion-worker-pool"
import { shouldUseWebpWasm } from "@imify/engine/converter/webp-encoder"
import type { BatchQueueItem, BatchRunMode, BatchSummary, BatchWatermarkConfig } from "../types"
import { MAX_TOTAL_QUEUE_BYTES, sleep, toMb } from "../utils"
import {
  executeProcessorItem,
  prepareWatermarkExecutionContext,
  type WatermarkExecutionContext
} from "../../processor-pipeline"
import {
  detectOptimalConcurrency,
  resolveSafeBatchConcurrency
} from "../../performance-preferences"

function hasHeavyWasmEncoderConfig(config: FormatConfig): boolean {
  if (config.format === "avif" || config.format === "jxl") {
    return true
  }
  if (config.format === "webp") {
    return shouldUseWebpWasm({ quality: config.quality, webp: config.formatOptions?.webp })
  }
  if (config.format === "jpg") {
    return Boolean(config.formatOptions?.mozjpeg?.enabled)
  }
  if (config.format === "png") {
    const png = config.formatOptions?.png
    return Boolean(
      png?.oxipngCompression ||
        png?.cleanTransparentPixels ||
        png?.progressiveInterlaced ||
        png?.tinyMode
    )
  }
  return false
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError"
}

export interface BatchExecutionProgress {
  current: number
  total: number
  percent: number
  statusText: string
  startedAt: number
  concurrency: number
}

export interface BatchDirectToFolderOptions {
  enabled: boolean
  outputDir: string | null
  onDirectorySelected?: (dirPath: string) => void
}

export function useBatchExecution({
  queue,
  setQueue,
  config,
  concurrency,
  stripExif,
  fileNamePattern,
  watermark,
  directToFolder
}: {
  queue: BatchQueueItem[]
  setQueue: Dispatch<SetStateAction<BatchQueueItem[]>>
  config: FormatConfig
  concurrency?: number
  stripExif: boolean
  fileNamePattern: string
  watermark: BatchWatermarkConfig
  directToFolder?: BatchDirectToFolderOptions
}) {
  const { t } = useTranslation("processor")
  const effectiveConcurrency = concurrency ?? detectOptimalConcurrency()
  const [isRunning, setIsRunning] = useState(false)
  const [cancelRequested, setCancelRequested] = useState(false)
  const [paused, setPaused] = useState(false)
  const [summary, setSummary] = useState<BatchSummary | null>(null)
  const [executionProgress, setExecutionProgress] = useState<BatchExecutionProgress | null>(null)
  const cancelRef = useRef(false)
  const pauseRef = useRef(false)
  const runAbortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    pauseRef.current = paused
  }, [paused])

  useEffect(() => {
    return () => {
      runAbortControllerRef.current?.abort()
      terminateConversionWorkerPool()
    }
  }, [])

  const setItemState = (
    id: string,
    partial: Partial<
      Pick<BatchQueueItem, "status" | "percent" | "message" | "outputBlob" | "outputBytes" | "savedPath" | "outputFileName">
    >
  ) => {
    setQueue((current) => {
      let changed = false
      const next = current.map((item) => {
        if (item.id !== id) {
          return item
        }
        const merged = { ...item, ...partial }
        const isSame =
          merged.status === item.status &&
          merged.percent === item.percent &&
          merged.message === item.message &&
          merged.outputBlob === item.outputBlob &&
          merged.outputBytes === item.outputBytes &&
          merged.savedPath === item.savedPath &&
          merged.outputFileName === item.outputFileName
        if (isSame) {
          return item
        }
        changed = true
        return merged
      })
      return changed ? next : current
    })
  }

  const processItem = async (
    item: BatchQueueItem,
    itemIndex: number,
    totalQueueCount: number,
    totalRunCount: number,
    watermarkContext: WatermarkExecutionContext,
    signal: AbortSignal,
    outputDirectoryPath: string | null,
    inputValue?: string
  ): Promise<"success" | "error" | "canceled"> => {
    if (signal.aborted || cancelRef.current) {
      return "canceled"
    }

    setItemState(item.id, {
      status: "processing",
      percent: 12,
      message: undefined,
      outputBlob: undefined,
      outputBytes: undefined,
      savedPath: undefined,
      outputFileName: undefined
    })

    try {
      const result = await executeProcessorItem({
        sourceFile: item.file,
        config,
        watermark,
        watermarkContext,
        stripExif,
        fileNamePattern,
        itemIndex,
        totalFiles: totalQueueCount,
        inputValue,
        executionContext: {
          mode: "batch",
          fileCount: totalRunCount,
          isLivePreview: false,
          widthHint: item.sourceWidth,
          heightHint: item.sourceHeight
        },
        signal,
        onStage: (_stage, percent) => {
          if (!signal.aborted && !cancelRef.current) {
            setItemState(item.id, { status: "processing", percent })
          }
        }
      })

      if (signal.aborted || cancelRef.current) {
        setItemState(item.id, { status: "queued", percent: 0, message: undefined })
        return "canceled"
      }

      if (outputDirectoryPath) {
        const written = await saveBlobToDirectory(
          outputDirectoryPath,
          result.outputFileName,
          result.outputBlob
        )
        setItemState(item.id, {
          status: "success",
          percent: 100,
          outputBlob: undefined,
          outputBytes: result.outputBlob.size,
          savedPath: written.path,
          outputFileName: written.fileName
        })
        return "success"
      }

      setItemState(item.id, {
        status: "success",
        percent: 100,
        outputBlob: result.outputBlob,
        outputBytes: result.outputBlob.size,
        savedPath: undefined,
        outputFileName: result.outputFileName
      })
      return "success"
    } catch (error) {
      if (isAbortError(error) || signal.aborted || cancelRef.current) {
        setItemState(item.id, {
          status: "queued",
          percent: 0,
          message: undefined,
          outputBlob: undefined,
          outputBytes: undefined,
          savedPath: undefined,
          outputFileName: undefined
        })
        return "canceled"
      }

      const message = toUserFacingConversionError(error, t("batchErrors.unknownConversion"))
      setItemState(item.id, {
        status: "error",
        percent: 100,
        message,
        outputBlob: undefined,
        outputBytes: undefined,
        savedPath: undefined,
        outputFileName: undefined
      })
      return "error"
    }
  }

  const startBatchExecution = async (
    itemsToProcess: BatchQueueItem[],
    mode: BatchRunMode,
    queueOrderSource: BatchQueueItem[],
    outputDirectoryPath: string | null,
    inputValue?: string
  ): Promise<void> => {
    if (!itemsToProcess.length) return
    const abortController = new AbortController()
    runAbortControllerRef.current = abortController
    cancelRef.current = false
    pauseRef.current = false
    setPaused(false)
    setCancelRequested(false)
    setSummary(null)
    setIsRunning(true)

    const startedAt = Date.now()
    const firstItem = itemsToProcess[0]
    const prefersNative = await resolvePreferNativeConversion(config, {
      mode: "batch",
      fileCount: itemsToProcess.length,
      isLivePreview: false,
      widthHint: firstItem?.sourceWidth,
      heightHint: firstItem?.sourceHeight
    })
    const maxImagePixels = itemsToProcess.reduce((max, item) => {
      if (item.sourceWidth && item.sourceHeight) {
        return Math.max(max, item.sourceWidth * item.sourceHeight)
      }
      return max
    }, 0)
    const usesAdvancedResampling = Boolean(
      config.resize.resamplingAlgorithm &&
        config.resize.resamplingAlgorithm !== "browser-default" &&
        config.resize.mode !== "inherit" &&
        (config.resize.mode as string) !== "none"
    )
    const usesNativeResizer =
      usesAdvancedResampling &&
      (await canUseNativeResizer(config.resize.resamplingAlgorithm))
    const runConcurrency = resolveSafeBatchConcurrency({
      requestedConcurrency: effectiveConcurrency,
      prefersNative,
      usesAdvancedWasmResampling: usesAdvancedResampling && !usesNativeResizer,
      usesWasmEncoder: hasHeavyWasmEncoderConfig(config),
      maxImagePixels
    })
    const usesConversionWorkerPool = !prefersNative && shouldRunConversionInWorker(config)
    const workerPoolFormat =
      usesConversionWorkerPool && config.format !== "pdf" ? config.format : null
    if (workerPoolFormat) {
      setConversionWorkerPoolSize(workerPoolFormat, runConcurrency)
    }

    const watermarkContext = await prepareWatermarkExecutionContext(watermark)
    const queueIndexById = new Map<string, number>()
    queueOrderSource.forEach((entry, idx) => {
      queueIndexById.set(entry.id, idx + 1)
    })

    let successCount = 0
    let failedCount = 0

    try {
      const totalItems = itemsToProcess.length
      const totalQueueCount = Math.max(queueOrderSource.length, totalItems)
      let nextItemIndex = 0

      const pushBatchProgress = () => {
        const processed = successCount + failedCount
        const percent = Math.round((processed / totalItems) * 100)
        setExecutionProgress({
          current: processed,
          total: totalItems,
          percent,
          statusText: t("batchProgressProcessed", { processed, total: totalItems }),
          startedAt,
          concurrency: runConcurrency
        })
      }

      const runWorkerSlot = async () => {
        while (!cancelRef.current && !abortController.signal.aborted) {
          while (pauseRef.current && !cancelRef.current && !abortController.signal.aborted) {
            await sleep(120)
          }
          if (cancelRef.current || abortController.signal.aborted || nextItemIndex >= totalItems) {
            return
          }
          const currentIndex = nextItemIndex
          nextItemIndex += 1
          const currentItem = itemsToProcess[currentIndex]
          const stableQueueIndex = queueIndexById.get(currentItem.id) ?? currentIndex + 1
          const status = await processItem(
            currentItem,
            stableQueueIndex,
            totalQueueCount,
            totalItems,
            watermarkContext,
            abortController.signal,
            outputDirectoryPath,
            inputValue
          )
          if (status === "success") {
            successCount += 1
          } else if (status === "error") {
            failedCount += 1
          }
          pushBatchProgress()
        }
      }

      pushBatchProgress()
      await Promise.all(
        Array.from(
          { length: Math.max(1, Math.min(runConcurrency, totalItems)) },
          () => runWorkerSlot()
        )
      )
    } finally {
      watermarkContext.dispose()
      const total = itemsToProcess.length
      const durationMs = Date.now() - startedAt
      const canceled = cancelRef.current || abortController.signal.aborted
      runAbortControllerRef.current = null
      setSummary({ mode, total, success: successCount, failed: failedCount, canceled, durationMs })
      setExecutionProgress(null)
      setIsRunning(false)
      setCancelRequested(false)
      setPaused(false)
      pauseRef.current = false
      cancelRef.current = false
      if (config.format !== "pdf") {
        terminateConversionWorkerPool(config.format)
      }
    }
  }

  const runBatch = async (mode: BatchRunMode = "all", inputValue?: string) => {
    if (isRunning) return
    let candidateItems: BatchQueueItem[] = []

    if (mode === "failed") {
      candidateItems = queue.filter((item) => item.status === "error")
    } else if (mode === "all_retry") {
      candidateItems = queue
    } else {
      candidateItems = queue.filter((item) => item.status === "queued" || item.status === "error")
    }

    if (!candidateItems.length) return

    let outputDirectoryPath: string | null = null
    if (directToFolder?.enabled) {
      outputDirectoryPath = directToFolder.outputDir || (await pickSaveDirectory())
      if (!outputDirectoryPath) {
        return
      }
      directToFolder.onDirectorySelected?.(outputDirectoryPath)
    }

    if (!outputDirectoryPath) {
      const selectedBytes = candidateItems.reduce((sum, item) => sum + item.file.size, 0)
      if (selectedBytes > MAX_TOTAL_QUEUE_BYTES) {
        const confirmed = await confirmOomWarning(toMb(selectedBytes), String(toMb(MAX_TOTAL_QUEUE_BYTES)))
        if (!confirmed) return
      }
    }

    let itemsToProcess = candidateItems
    let queueOrderSource = queue
    if (mode === "all_retry") {
      const resetItems = queue.map((item) => ({
        ...item,
        status: "queued" as const,
        percent: 0,
        message: undefined,
        outputBlob: undefined,
        outputBytes: undefined,
        savedPath: undefined,
        outputFileName: undefined
      }))
      setQueue(resetItems)
      itemsToProcess = resetItems
      queueOrderSource = resetItems
    }

    await startBatchExecution(itemsToProcess, mode, queueOrderSource, outputDirectoryPath, inputValue)
  }

  const requestCancel = () => {
    setCancelRequested(true)
    cancelRef.current = true
    runAbortControllerRef.current?.abort()
    if (shouldRunConversionInWorker(config) && config.format !== "pdf") {
      terminateConversionWorkerPool(config.format)
    }
  }

  const togglePause = () => setPaused((current) => !current)
  const clearSummary = () => setSummary(null)

  return {
    isRunning,
    paused,
    cancelRequested,
    summary,
    executionProgress,
    runBatch,
    requestCancel,
    togglePause,
    clearSummary
  }
}
