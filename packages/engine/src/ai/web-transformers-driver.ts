import type {
  AiProgressEvent,
  BackgroundRemovalDriver,
  BackgroundRemovalDriverRequest,
  UpscalerDriver,
  UpscalerDriverRequest
} from "./driver"

/**
 * Wraps a Web Worker implementation (such as `@huggingface/transformers`)
 * behind the platform-agnostic BackgroundRemovalDriver interface.
 */
export function createWorkerBackgroundRemovalDriver(
  createWorker: () => Worker
): BackgroundRemovalDriver {
  let worker: Worker | null = null

  const ensureWorker = (): Worker => {
    if (!worker) {
      worker = createWorker()
    }
    return worker
  }

  return {
    id: "web-transformers-bg-removal",
    kind: "local-worker",
    run(request: BackgroundRemovalDriverRequest, onProgress?: (event: AiProgressEvent) => void) {
      const targetWorker = ensureWorker()

      return new Promise<unknown>((resolve, reject) => {
        const cleanup = () => {
          targetWorker.removeEventListener("message", onMessage)
          targetWorker.removeEventListener("error", onError)
        }

        const onMessage = (event: MessageEvent) => {
          const { action, payload } = event.data ?? {}
          if (action === "download-progress" && payload) {
            onProgress?.({
              status: payload.status ?? "progress",
              file: payload.file,
              progress: payload.progress
            })
            return
          }
          if (action === "segmentation-result") {
            cleanup()
            resolve(payload?.output)
            return
          }
          if (action === "error") {
            cleanup()
            reject(new Error(payload?.message || "Background removal failed"))
          }
        }

        const onError = () => {
          cleanup()
          reject(new Error("AI Worker failed. Please refresh."))
        }

        targetWorker.addEventListener("message", onMessage)
        targetWorker.addEventListener("error", onError)
        targetWorker.postMessage({
          action: "remove-background",
          payload: {
            image: request.image,
            options: {
              modelId: request.modelId,
              dtype: request.dtype,
              quantized: request.quantized,
              wasmPaths: request.wasmPaths
            }
          }
        })
      })
    },
    dispose() {
      worker?.terminate()
      worker = null
    }
  }
}

/**
 * Wraps a Web Worker upscaler implementation behind the platform-agnostic UpscalerDriver interface.
 */
export function createWorkerUpscalerDriver(createWorker: () => Worker): UpscalerDriver {
  let worker: Worker | null = null

  const ensureWorker = (): Worker => {
    if (!worker) {
      worker = createWorker()
    }
    return worker
  }

  return {
    id: "web-transformers-upscaler",
    kind: "local-worker",
    run(request: UpscalerDriverRequest, onProgress?: (event: AiProgressEvent) => void) {
      const targetWorker = ensureWorker()

      return new Promise<ImageData>((resolve, reject) => {
        const cleanup = () => {
          targetWorker.removeEventListener("message", onMessage)
          targetWorker.removeEventListener("error", onError)
        }

        const onMessage = (event: MessageEvent) => {
          const { action, payload } = event.data ?? {}
          if (action === "download-progress" && payload) {
            onProgress?.({
              status: payload.status ?? "progress",
              file: payload.file,
              progress: payload.progress
            })
            return
          }
          if (action === "processing-progress" && payload) {
            onProgress?.({
              status: "processing",
              percent: payload.percent,
              message: payload.message
            })
            return
          }
          if (action === "upscale-result" && payload) {
            cleanup()
            resolve(
              new ImageData(
                new Uint8ClampedArray(payload.data),
                payload.width,
                payload.height
              )
            )
            return
          }
          if (action === "error") {
            cleanup()
            reject(new Error(payload?.message || "Image upscaling failed"))
          }
        }

        const onError = () => {
          cleanup()
          reject(new Error("AI Worker failed. Please refresh."))
        }

        targetWorker.addEventListener("message", onMessage)
        targetWorker.addEventListener("error", onError)
        targetWorker.postMessage({
          action: "upscale",
          payload: {
            image: request.image,
            options: {
              modelId: request.modelId,
              scaleFactor: request.scaleFactor,
              denoiseLevel: request.denoiseLevel,
              processingMode: request.processingMode,
              dtype: request.dtype,
              quantized: request.quantized,
              wasmPaths: request.wasmPaths
            }
          }
        })
      })
    },
    dispose() {
      worker?.terminate()
      worker = null
    }
  }
}
