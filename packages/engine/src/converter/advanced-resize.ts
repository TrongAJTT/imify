import { normalizeResizeResamplingAlgorithm } from "@imify/core/resize-resampling"
import type { ResizeResamplingAlgorithm } from "@imify/core/types"
import { tryResizeWithAdaptiveNativeBridge } from "../adaptive-router"
import { resolveEngineWasmNamedModule, resolveEngineWasmUrl } from "./runtime-adapter"

type AdvancedResamplingAlgorithm = Exclude<ResizeResamplingAlgorithm, "browser-default">

const RESIZE_WASM_FILE = "squoosh_resize_bg.wasm"
const HQX_WASM_FILE = "squooshhqx_bg.wasm"
const MAGIC_KERNEL_WASM_FILE = "jsquash_magic_kernel_bg.wasm"

const RESIZE_METHOD_INDEX = {
  catrom: 1,
  lanczos3: 3
} as const

const MAGIC_KERNEL_METHOD = "magicKernel"

const HQX_MIN_FACTOR = 1
const HQX_MAX_FACTOR = 4

type ResizeWasmInit = (input?: string) => Promise<unknown>
type ResizeWasmFn = (
  inputImage: Uint8Array,
  inputWidth: number,
  inputHeight: number,
  outputWidth: number,
  outputHeight: number,
  methodIndex: number,
  premultiply: boolean,
  colorSpaceConversion: boolean
) => Uint8ClampedArray
type HqxWasmFn = (
  inputImage: Uint32Array,
  inputWidth: number,
  inputHeight: number,
  factor: number
) => Uint32Array
type MagicKernelWasmFn = (
  inputImage: Uint8Array,
  inputWidth: number,
  inputHeight: number,
  outputWidth: number,
  outputHeight: number,
  version: string
) => ImageData

let initResize: ResizeWasmInit | null = null
let resizeWithWasm: ResizeWasmFn | null = null
let initHqx: ResizeWasmInit | null = null
let hqxResize: HqxWasmFn | null = null
let initMagicKernel: ResizeWasmInit | null = null
let magicKernelResize: MagicKernelWasmFn | null = null

function clampFactor(value: number): number {
  return Math.max(HQX_MIN_FACTOR, Math.min(HQX_MAX_FACTOR, Math.round(value)))
}

let resizeWasmReady: Promise<unknown> | null = null
let hqxWasmReady: Promise<unknown> | null = null
let magicKernelWasmReady: Promise<unknown> | null = null

function resolveWasmAssetUrl(fileName: string): string {
  return resolveEngineWasmUrl(fileName)
}

async function ensureResizeModuleLoaded(): Promise<void> {
  if (initResize && resizeWithWasm) {
    return
  }
  const runtimeModule = resolveEngineWasmNamedModule("squoosh_resize.js")
  const module =
    runtimeModule ??
    (await import(/* webpackIgnore: true */ /* @vite-ignore */ resolveWasmAssetUrl("squoosh_resize.js")))
  initResize = (module.default ?? module) as ResizeWasmInit
  resizeWithWasm = (module as { resize?: ResizeWasmFn }).resize ?? null
  if (!initResize || !resizeWithWasm) {
    throw new Error("Resize WASM module did not expose expected functions")
  }
}

async function ensureHqxModuleLoaded(): Promise<void> {
  if (initHqx && hqxResize) {
    return
  }
  const runtimeModule = resolveEngineWasmNamedModule("squooshhqx.js")
  const module =
    runtimeModule ??
    (await import(/* webpackIgnore: true */ /* @vite-ignore */ resolveWasmAssetUrl("squooshhqx.js")))
  initHqx = (module.default ?? module) as ResizeWasmInit
  hqxResize = (module as { resize?: HqxWasmFn }).resize ?? null
  if (!initHqx || !hqxResize) {
    throw new Error("HQX WASM module did not expose expected functions")
  }
}

async function ensureMagicKernelModuleLoaded(): Promise<void> {
  if (initMagicKernel && magicKernelResize) {
    return
  }
  const runtimeModule = resolveEngineWasmNamedModule("jsquash_magic_kernel.js")
  const module =
    runtimeModule ??
    (await import(/* webpackIgnore: true */ /* @vite-ignore */ resolveWasmAssetUrl("jsquash_magic_kernel.js")))
  initMagicKernel = (module.default ?? module) as ResizeWasmInit
  magicKernelResize = (module as { resize?: MagicKernelWasmFn }).resize ?? null
  if (!initMagicKernel || !magicKernelResize) {
    throw new Error("Magic Kernel WASM module did not expose expected functions")
  }
}

function ensureResizeWasm(): Promise<unknown> {
  if (!resizeWasmReady) {
    resizeWasmReady = (async () => {
      await ensureResizeModuleLoaded()
      await (initResize as ResizeWasmInit)(resolveWasmAssetUrl(RESIZE_WASM_FILE))
    })().catch((error) => {
      resizeWasmReady = null
      throw error
    })
  }

  return resizeWasmReady
}

function ensureHqxWasm(): Promise<unknown> {
  if (!hqxWasmReady) {
    hqxWasmReady = (async () => {
      await ensureHqxModuleLoaded()
      await (initHqx as ResizeWasmInit)(resolveWasmAssetUrl(HQX_WASM_FILE))
    })().catch((error) => {
      hqxWasmReady = null
      throw error
    })
  }

  return hqxWasmReady
}

function ensureMagicKernelWasm(): Promise<unknown> {
  if (!magicKernelWasmReady) {
    magicKernelWasmReady = (async () => {
      await ensureMagicKernelModuleLoaded()
      await (initMagicKernel as ResizeWasmInit)(resolveWasmAssetUrl(MAGIC_KERNEL_WASM_FILE))
    })().catch((error) => {
      magicKernelWasmReady = null
      throw error
    })
  }

  return magicKernelWasmReady
}

function imageDataToUint8(imageData: ImageData): Uint8Array {
  return new Uint8Array(
    imageData.data.buffer,
    imageData.data.byteOffset,
    imageData.data.byteLength
  )
}

function imageDataToUint32(imageData: ImageData): Uint32Array {
  const { data } = imageData
  if (data.byteOffset % 4 === 0 && data.byteLength % 4 === 0) {
    return new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4)
  }
  return new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
}

function toImageData(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): ImageData {
  return new ImageData(rgba, width, height)
}

async function resizeWithLanczos3(
  sourceImageData: ImageData,
  targetWidth: number,
  targetHeight: number,
  signal?: AbortSignal
): Promise<ImageData> {
  const nativeResized = await tryResizeWithAdaptiveNativeBridge({
    rgba: sourceImageData.data,
    srcWidth: sourceImageData.width,
    srcHeight: sourceImageData.height,
    dstWidth: targetWidth,
    dstHeight: targetHeight,
    algorithm: "lanczos3",
    signal
  })
  if (nativeResized) {
    return toImageData(nativeResized, targetWidth, targetHeight)
  }

  await ensureResizeWasm()
  const resizedRgba = (resizeWithWasm as ResizeWasmFn)(
    imageDataToUint8(sourceImageData),
    sourceImageData.width,
    sourceImageData.height,
    targetWidth,
    targetHeight,
    RESIZE_METHOD_INDEX.lanczos3,
    true,
    true
  )

  return toImageData(resizedRgba, targetWidth, targetHeight)
}

async function resizeWithHqxAlgorithm(
  sourceImageData: ImageData,
  targetWidth: number,
  targetHeight: number,
  signal?: AbortSignal
): Promise<ImageData> {
  const widthRatio = targetWidth / sourceImageData.width
  const heightRatio = targetHeight / sourceImageData.height
  const upscaleFactor = clampFactor(Math.ceil(Math.max(widthRatio, heightRatio)))

  if (upscaleFactor <= 1) {
    return resizeWithLanczos3(sourceImageData, targetWidth, targetHeight, signal)
  }

  await ensureHqxWasm()
  const hqxPixels = (hqxResize as HqxWasmFn)(
    imageDataToUint32(sourceImageData),
    sourceImageData.width,
    sourceImageData.height,
    upscaleFactor
  )

  const hqxImageData = new ImageData(
    new Uint8ClampedArray(hqxPixels.buffer),
    sourceImageData.width * upscaleFactor,
    sourceImageData.height * upscaleFactor
  )

  if (hqxImageData.width === targetWidth && hqxImageData.height === targetHeight) {
    return hqxImageData
  }

  const nativeRefined = await tryResizeWithAdaptiveNativeBridge({
    rgba: hqxImageData.data,
    srcWidth: hqxImageData.width,
    srcHeight: hqxImageData.height,
    dstWidth: targetWidth,
    dstHeight: targetHeight,
    algorithm: "catrom",
    signal
  })
  if (nativeRefined) {
    return toImageData(nativeRefined, targetWidth, targetHeight)
  }

  await ensureResizeWasm()
  const refinedRgba = (resizeWithWasm as ResizeWasmFn)(
    imageDataToUint8(hqxImageData),
    hqxImageData.width,
    hqxImageData.height,
    targetWidth,
    targetHeight,
    RESIZE_METHOD_INDEX.catrom,
    true,
    true
  )

  return toImageData(refinedRgba, targetWidth, targetHeight)
}

async function resizeWithMagicKernelAlgorithm(
  sourceImageData: ImageData,
  targetWidth: number,
  targetHeight: number,
  signal?: AbortSignal
): Promise<ImageData> {
  await ensureMagicKernelWasm()
  const result = (magicKernelResize as MagicKernelWasmFn)(
    imageDataToUint8(sourceImageData),
    sourceImageData.width,
    sourceImageData.height,
    targetWidth,
    targetHeight,
    MAGIC_KERNEL_METHOD
  )

  if (result instanceof ImageData) {
    return result
  }

  return resizeWithLanczos3(sourceImageData, targetWidth, targetHeight, signal)
}

export async function resizeImageDataWithAlgorithm(
  sourceImageData: ImageData,
  targetWidth: number,
  targetHeight: number,
  algorithm: ResizeResamplingAlgorithm,
  signal?: AbortSignal
): Promise<ImageData | null> {
  const normalizedAlgorithm = normalizeResizeResamplingAlgorithm(algorithm)

  if (normalizedAlgorithm === "browser-default") {
    return null
  }

  if (sourceImageData.width === targetWidth && sourceImageData.height === targetHeight) {
    return sourceImageData
  }

  try {
    const normalizedTargetWidth = Math.max(1, Math.round(targetWidth))
    const normalizedTargetHeight = Math.max(1, Math.round(targetHeight))

    if (normalizedAlgorithm === "lanczos3") {
      return await resizeWithLanczos3(
        sourceImageData,
        normalizedTargetWidth,
        normalizedTargetHeight,
        signal
      )
    }

    if (normalizedAlgorithm === "hqx") {
      return await resizeWithHqxAlgorithm(
        sourceImageData,
        normalizedTargetWidth,
        normalizedTargetHeight,
        signal
      )
    }

    return await resizeWithMagicKernelAlgorithm(
      sourceImageData,
      normalizedTargetWidth,
      normalizedTargetHeight,
      signal
    )
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError" || signal?.aborted) {
      throw error
    }
    return null
  }
}
