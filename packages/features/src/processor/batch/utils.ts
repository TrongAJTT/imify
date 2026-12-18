import { APP_CONFIG } from "@imify/core/config"
import { downloadWithFilename, formatBytes, withBatchResize } from "../processor-utils"

export const MAX_FILE_SIZE_BYTES = APP_CONFIG.BATCH.MAX_FILE_SIZE_MB * 1024 * 1024
export const MAX_TOTAL_QUEUE_BYTES = APP_CONFIG.BATCH.OOM_WARNING_MB * 1024 * 1024

export { downloadWithFilename, formatBytes, withBatchResize }

export function toMb(sizeInBytes: number): number {
  return Math.round(sizeInBytes / 1024 / 1024)
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export async function runWithConcurrency<TInput, TOutput>(
  items: readonly TInput[],
  concurrency: number,
  worker: (item: TInput, index: number) => Promise<TOutput>
): Promise<TOutput[]> {
  if (!items.length) {
    return []
  }

  const results = new Array<TOutput>(items.length)
  const workerCount = Math.max(1, Math.min(Math.floor(concurrency) || 1, items.length))
  let nextIndex = 0

  const runSlot = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex
      nextIndex += 1
      results[current] = await worker(items[current], current)
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runSlot()))
  return results
}
