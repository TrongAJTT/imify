import type {
  AiProgressEvent,
  BackgroundRemovalDriver,
  BackgroundRemovalDriverRequest,
  UpscalerDriver,
  UpscalerDriverRequest
} from "./driver"

export interface CloudByokAiConfig {
  enabled: boolean
  endpointUrl: string
  apiKey: string
  userConsented: boolean
}

export const CLOUD_AI_BYOK_STORAGE_KEY = "imify_cloud_ai_byok_config"

export function readCloudByokAiConfig(): CloudByokAiConfig {
  if (typeof window === "undefined") {
    return { enabled: false, endpointUrl: "", apiKey: "", userConsented: false }
  }
  try {
    const raw = window.localStorage.getItem(CLOUD_AI_BYOK_STORAGE_KEY)
    if (!raw) {
      return { enabled: false, endpointUrl: "", apiKey: "", userConsented: false }
    }
    const parsed = JSON.parse(raw) as Partial<CloudByokAiConfig>
    return {
      enabled: Boolean(parsed.enabled),
      endpointUrl: typeof parsed.endpointUrl === "string" ? parsed.endpointUrl : "",
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      userConsented: Boolean(parsed.userConsented)
    }
  } catch {
    return { enabled: false, endpointUrl: "", apiKey: "", userConsented: false }
  }
}

export function persistCloudByokAiConfig(config: CloudByokAiConfig): void {
  if (typeof window === "undefined") {
    return
  }
  try {
    window.localStorage.setItem(CLOUD_AI_BYOK_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage quota errors.
  }
}

function toBlobPayload(image: string | ArrayBuffer | Uint8Array): Blob {
  if (image instanceof Uint8Array) {
    const copy = new Uint8Array(image.byteLength)
    copy.set(image)
    return new Blob([copy.buffer], { type: "image/png" })
  }
  if (image instanceof ArrayBuffer) {
    return new Blob([image], { type: "image/png" })
  }
  return new Blob([image], { type: "text/plain" })
}

async function postImageToByokEndpoint(
  task: "background-removal" | "upscaler",
  image: string | ArrayBuffer | Uint8Array,
  metadata: Record<string, unknown>,
  config: CloudByokAiConfig,
  onProgress?: (event: AiProgressEvent) => void
): Promise<Blob> {
  if (!config.enabled || !config.userConsented) {
    throw new Error("Cloud AI (BYOK) requires explicit user opt-in consent before uploading images.")
  }
  if (!config.endpointUrl.trim()) {
    throw new Error("Cloud AI (BYOK) endpoint URL is not configured.")
  }

  onProgress?.({ status: "processing", percent: 25, message: "Uploading to configured BYOK Cloud endpoint..." })

  const formData = new FormData()
  formData.append("task", task)
  formData.append("image", toBlobPayload(image))
  formData.append("options", JSON.stringify(metadata))

  const headers: Record<string, string> = {}
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`
  }

  const response = await fetch(config.endpointUrl.trim(), {
    method: "POST",
    headers,
    body: formData
  })

  if (!response.ok) {
    throw new Error(`Cloud AI request failed with status ${response.status}`)
  }

  onProgress?.({ status: "processing", percent: 90, message: "Receiving Cloud AI result..." })
  return response.blob()
}

export function createCloudByokBackgroundRemovalDriver(
  getConfig: () => CloudByokAiConfig = readCloudByokAiConfig
): BackgroundRemovalDriver {
  return {
    id: "cloud-byok-bg-removal",
    kind: "cloud-byok",
    async run(request: BackgroundRemovalDriverRequest, onProgress?: (event: AiProgressEvent) => void) {
      return postImageToByokEndpoint(
        "background-removal",
        request.image,
        { modelId: request.modelId },
        getConfig(),
        onProgress
      )
    }
  }
}

export function createCloudByokUpscalerDriver(
  getConfig: () => CloudByokAiConfig = readCloudByokAiConfig
): UpscalerDriver {
  return {
    id: "cloud-byok-upscaler",
    kind: "cloud-byok",
    async run(request: UpscalerDriverRequest, onProgress?: (event: AiProgressEvent) => void) {
      const blob = await postImageToByokEndpoint(
        "upscaler",
        request.image,
        { modelId: request.modelId, scaleFactor: request.scaleFactor, denoiseLevel: request.denoiseLevel },
        getConfig(),
        onProgress
      )
      const bitmap = await createImageBitmap(blob)
      try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          throw new Error("Unable to decode Cloud AI upscaled image")
        }
        ctx.drawImage(bitmap, 0, 0)
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
      } finally {
        bitmap.close()
      }
    }
  }
}
