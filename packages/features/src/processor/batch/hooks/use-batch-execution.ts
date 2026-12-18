import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { toUserFacingConversionError } from "@imify/core/error-utils"
import type { FormatConfig } from "@imify/core/types"
import { confirmOomWarning } from "@imify/stores"
import { shouldRunConversionInWorker } from "@imify/engine/converter"
import { setConversionWorkerPoolSize, terminateConversionWorkerPool } from "@imify/engine/converter/conversion-worker-pool"
import type { BatchQueueItem, BatchRunMode, BatchSummary, BatchWatermarkConfig } from "../types"
import { MAX_TOTAL_QUEUE_BYTES, sleep, toMb } from "../utils"
import {
  executeProcessorItem,
  prepareWatermarkExecutionContext,
  type WatermarkExecutionContext
} from "../../processor-pipeline"
import { detectOptimalConcurrency } from "../../performance-preferences"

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

export function useBatchExecution({
  queue,
  setQueue,
  config,
  concurrency,
  stripExif,
  fileNamePattern,
  watermark
}: {
  queue: BatchQueueItem[]
  setQueue: Dispatch<SetStateAction<BatchQueueItem[]>>
  config: FormatConfig
  concurrency?: number
  stripExif: boolean
  fileNamePattern: string
  watermark: BatchWatermarkConfig
}) {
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
    partial: Partial<Pick<BatchQueueItem, "status" | "percent" | "message" | "outputBlob" | "outputFileName">>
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
    watermarkContext: WatermarkExecutionContext,
    signal: AbortSignal,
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

      setItemState(item.id, {
        status: "success",
        percent: 100,
        outputBlob: result.outputBlob,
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
          outputFileName: undefined
        })
        return "canceled"
      }

      const message = toUserFacingConversionError(error, "Unknown batch conversion error")
      setItemState(item.id, {
        status: "error",
        percent: 100,
        message,
        outputBlob: undefined,
        outputFileName: undefined
      })
      return "error"
    }
  }

  const startBatchExecution = async (
    itemsToProcess: BatchQueueItem[],
    mode: BatchRunMode,
    queueOrderSource: BatchQueueItem[],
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
    const usesConversionWorkerPool = shouldRunConversionInWorker(config)
    const workerPoolFormat = usesConversionWorkerPool && config.format !== "pdf" ? config.format : null
    if (workerPoolFormat) {
      setConversionWorkerPoolSize(workerPoolFormat, effectiveConcurrency)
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
          statusText: `Processed ${processed}/${totalItems} files`,
          startedAt,
          concurrency: effectiveConcurrency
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
            watermarkContext,
            abortController.signal,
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
          { length: Math.max(1, Math.min(effectiveConcurrency, totalItems)) },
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
      if (workerPoolFormat) {
        terminateConversionWorkerPool(workerPoolFormat)
      }
    }
  }

  const runBatch = async (mode: BatchRunMode = "all", inputValue?: string) => {
    if (isRunning) return
    let itemsToProcess: BatchQueueItem[] = []
    let queueOrderSource = queue

    if (mode === "failed") {
      itemsToProcess = queue.filter((item) => item.status === "error")
    } else if (mode === "all_retry") {
      const resetItems = queue.map((item) => ({
        ...item,
        status: "queued" as const,
        percent: 0,
        message: undefined,
        outputBlob: undefined,
        outputFileName: undefined
      }))
      setQueue(resetItems)
      itemsToProcess = resetItems
      queueOrderSource = resetItems
    } else {
      itemsToProcess = queue.filter((item) => item.status === "queued" || item.status === "error")
    }

    if (!itemsToProcess.length) return
    const selectedBytes = itemsToProcess.reduce((sum, item) => sum + item.file.size, 0)
    if (selectedBytes > MAX_TOTAL_QUEUE_BYTES) {
      const confirmed = await confirmOomWarning(toMb(selectedBytes), String(toMb(MAX_TOTAL_QUEUE_BYTES)))
      if (!confirmed) return
    }
    await startBatchExecution(itemsToProcess, mode, queueOrderSource, inputValue)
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
