export type AiDriverKind = "local-worker" | "native-desktop" | "cloud-byok"

export interface AiProgressEvent {
  status: "initiate" | "progress" | "done" | "ready" | "processing"
  file?: string
  progress?: number
  percent?: number
  message?: string
}

export interface BackgroundRemovalDriverRequest {
  image: string | ArrayBuffer | Uint8Array
  modelId: string
  dtype?: string
  quantized?: boolean
  wasmPaths?: Record<string, string>
}

export interface BackgroundRemovalDriver {
  readonly id: string
  readonly kind: AiDriverKind
  run: (
    request: BackgroundRemovalDriverRequest,
    onProgress?: (event: AiProgressEvent) => void
  ) => Promise<unknown>
  dispose?: () => void
}

export interface UpscalerDriverRequest {
  image: string | ArrayBuffer | Uint8Array
  modelId: string
  scaleFactor: number
  denoiseLevel: number
  processingMode: "fast" | "safe"
  dtype?: string
  quantized?: boolean
  wasmPaths?: Record<string, string>
}

export interface UpscalerDriver {
  readonly id: string
  readonly kind: AiDriverKind
  run: (
    request: UpscalerDriverRequest,
    onProgress?: (event: AiProgressEvent) => void
  ) => Promise<ImageData>
  dispose?: () => void
}

export interface AiDriverRegistryPatch {
  backgroundRemoval?: BackgroundRemovalDriver | null
  upscaler?: UpscalerDriver | null
}

let activeBackgroundRemovalDriver: BackgroundRemovalDriver | null = null
let activeUpscalerDriver: UpscalerDriver | null = null

export function registerAiDrivers(drivers: AiDriverRegistryPatch): void {
  if ("backgroundRemoval" in drivers) {
    activeBackgroundRemovalDriver?.dispose?.()
    activeBackgroundRemovalDriver = drivers.backgroundRemoval ?? null
  }
  if ("upscaler" in drivers) {
    activeUpscalerDriver?.dispose?.()
    activeUpscalerDriver = drivers.upscaler ?? null
  }
}

export function getBackgroundRemovalDriver(): BackgroundRemovalDriver | null {
  return activeBackgroundRemovalDriver
}

export function getUpscalerDriver(): UpscalerDriver | null {
  return activeUpscalerDriver
}

export function clearAiDrivers(): void {
  activeBackgroundRemovalDriver?.dispose?.()
  activeUpscalerDriver?.dispose?.()
  activeBackgroundRemovalDriver = null
  activeUpscalerDriver = null
}
