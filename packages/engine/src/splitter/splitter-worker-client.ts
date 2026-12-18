import {
  buildSplitterSplitPlan,
  type SplitterImageDataLike,
  type SplitterSplitPlan,
  type SplitterSplitSettings,
} from "@imify/core/splitter"
import { createEngineSplitterWorker } from "../converter/runtime-adapter"
import type {
  SplitterWorkerRequest,
  SplitterWorkerResponse,
} from "./splitter.worker"

type PendingRequest = {
  resolve: (plan: SplitterSplitPlan) => void
  reject: (error: Error) => void
}

let sharedWorker: Worker | null = null
let workerDisabled = false
let nextRequestId = 1
const pendingRequests = new Map<number, PendingRequest>()

function rejectAndClearPending(error: Error): void {
  pendingRequests.forEach(({ reject }) => reject(error))
  pendingRequests.clear()
}

function getOrCreateSplitterWorker(): Worker | null {
  if (workerDisabled || typeof Worker === "undefined") {
    return null
  }
  if (sharedWorker) {
    return sharedWorker
  }

  try {
    const worker = createEngineSplitterWorker()
    if (!worker) {
      return null
    }

    worker.onmessage = (event: MessageEvent<SplitterWorkerResponse>) => {
      const response = event.data
      const pending = pendingRequests.get(response.id)
      if (!pending) {
        return
      }
      pendingRequests.delete(response.id)
      if (response.ok) {
        pending.resolve(response.plan)
      } else {
        pending.reject(new Error(response.error))
      }
    }

    worker.onerror = () => {
      workerDisabled = true
      sharedWorker = null
      worker.terminate()
      rejectAndClearPending(new Error("Splitter worker crashed."))
    }

    sharedWorker = worker
    return worker
  } catch {
    workerDisabled = true
    return null
  }
}

export function disposeSplitterWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate()
    sharedWorker = null
  }
  rejectAndClearPending(new Error("Splitter worker disposed."))
}

/**
 * Runs heavy pixel-scan split planning (color_match / auto_sprite) off the main
 * thread via the registered runtime Worker, transparently falling back to
 * main-thread execution when no worker adapter is available.
 *
 * The caller's `imageData` buffer is copied when posted so cached ImageData
 * on the main thread is never detached.
 */
export async function computeSplitPlanOffThread(args: {
  width: number
  height: number
  settings: SplitterSplitSettings
  imageData?: SplitterImageDataLike
}): Promise<SplitterSplitPlan> {
  const worker = getOrCreateSplitterWorker()
  if (!worker) {
    return buildSplitterSplitPlan(args)
  }

  const requestId = nextRequestId++
  let buffer: ArrayBuffer | undefined
  let transfer: Transferable[] = []

  if (args.imageData) {
    const { data } = args.imageData
    const copied = data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength,
    ) as ArrayBuffer
    buffer = copied
    transfer = [copied]
  }

  return new Promise<SplitterSplitPlan>((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject })
    const message: SplitterWorkerRequest = {
      id: requestId,
      width: args.width,
      height: args.height,
      settings: args.settings,
      buffer,
    }
    try {
      worker.postMessage(message, transfer)
    } catch {
      pendingRequests.delete(requestId)
      resolve(buildSplitterSplitPlan(args))
    }
  }).catch(() => buildSplitterSplitPlan(args))
}
