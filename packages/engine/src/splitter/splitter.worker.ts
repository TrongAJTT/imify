import {
  buildSplitterSplitPlan,
  type SplitterSplitPlan,
  type SplitterSplitSettings,
} from "@imify/core/splitter"

export interface SplitterWorkerRequest {
  id: number
  width: number
  height: number
  settings: SplitterSplitSettings
  /** Raw RGBA bytes copied from ImageData (safe to keep cached copy on main thread). */
  buffer?: ArrayBuffer
}

export interface SplitterWorkerSuccessResponse {
  id: number
  ok: true
  plan: SplitterSplitPlan
}

export interface SplitterWorkerErrorResponse {
  id: number
  ok: false
  error: string
}

export type SplitterWorkerResponse =
  | SplitterWorkerSuccessResponse
  | SplitterWorkerErrorResponse

self.onmessage = (event: MessageEvent<SplitterWorkerRequest>) => {
  const { id, width, height, settings, buffer } = event.data

  try {
    const imageData = buffer
      ? {
          width,
          height,
          data: new Uint8ClampedArray(buffer),
        }
      : undefined

    const plan = buildSplitterSplitPlan({
      width,
      height,
      settings,
      imageData,
    })

    const response: SplitterWorkerSuccessResponse = { id, ok: true, plan }
    self.postMessage(response)
  } catch (error) {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : "Unable to compute split plan in worker."
    const response: SplitterWorkerErrorResponse = {
      id,
      ok: false,
      error: message,
    }
    self.postMessage(response)
  }
}
