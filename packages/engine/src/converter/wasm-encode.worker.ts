import { ENGINE_WASM_VARIANTS, getCachedWasmEncoderModule } from "./wasm-module-loader"

type WorkerFormat = "avif" | "jxl" | "webp" | "mozjpeg"

interface EncodeRequestMessage {
  id: number
  type: "encode"
  format: WorkerFormat
  width: number
  height: number
  rgbaBuffer: ArrayBuffer
  options: Record<string, unknown>
}

interface EncodeSuccessMessage {
  id: number
  type: "result"
  ok: true
  encodedBuffer: ArrayBuffer
}

interface EncodeErrorMessage {
  id: number
  type: "result"
  ok: false
  error: string
}

type EncodeResponseMessage = EncodeSuccessMessage | EncodeErrorMessage

const workerPostMessage = globalThis as unknown as {
  postMessage: (message: EncodeResponseMessage, transfer?: Transferable[]) => void
}

self.onmessage = async (event: MessageEvent<EncodeRequestMessage>) => {
  const message = event.data

  if (!message || message.type !== "encode") {
    return
  }

  try {
    const selectVariant = ENGINE_WASM_VARIANTS[message.format]
    if (!selectVariant) {
      throw new Error(`Unsupported WASM worker format: ${message.format}`)
    }

    const encoderModule = await getCachedWasmEncoderModule(message.format, selectVariant)
    const rgbaBytes = new Uint8Array(message.rgbaBuffer)

    const encoded = encoderModule.encode(
      rgbaBytes,
      message.width,
      message.height,
      message.options
    )

    if (!encoded || encoded.byteLength === 0) {
      throw new Error(`${message.format.toUpperCase()} encoding failed in WASM worker`)
    }

    const encodedCopy = new Uint8Array(encoded.byteLength)
    encodedCopy.set(encoded)
    const encodedBuffer = encodedCopy.buffer

    const response: EncodeSuccessMessage = {
      id: message.id,
      type: "result",
      ok: true,
      encodedBuffer
    }

    workerPostMessage.postMessage(response, [encodedBuffer])
  } catch (error) {
    const response: EncodeErrorMessage = {
      id: message.id,
      type: "result",
      ok: false,
      error: error instanceof Error ? error.message : "Unknown WASM worker error"
    }

    workerPostMessage.postMessage(response)
  }
}

export {}
