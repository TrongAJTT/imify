import {
  resolveEngineWasmFactoryModule,
  resolveEngineWasmUrl,
  unwrapEngineWasmFactoryModule
} from "./runtime-adapter"

export interface WasmEncoderModule {
  encode: (
    data: Uint8Array,
    width: number,
    height: number,
    options: Record<string, unknown>
  ) => Uint8Array | null
}

export interface WasmModuleVariantSpec {
  jsFile: string
  wasmFile: string
}

// Standard 16-byte WebAssembly v128 SIMD feature probe.
const WASM_SIMD_PROBE_BYTES = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11
])

let cachedSimdSupport: boolean | null = null

/** Detects browser/webview support for WebAssembly v128 SIMD instructions. */
export function supportsWasmSimd(): boolean {
  if (cachedSimdSupport !== null) {
    return cachedSimdSupport
  }

  try {
    cachedSimdSupport =
      typeof WebAssembly !== "undefined" &&
      typeof WebAssembly.validate === "function" &&
      WebAssembly.validate(WASM_SIMD_PROBE_BYTES)
  } catch {
    cachedSimdSupport = false
  }

  return cachedSimdSupport
}

/**
 * Detects whether multi-threaded Emscripten WASM pthreads can run safely in this context.
 * Requires SharedArrayBuffer, cross-origin isolation (when exposed), and nested Worker support.
 */
export function supportsWasmThreads(): boolean {
  if (typeof SharedArrayBuffer === "undefined" || typeof Worker !== "function") {
    return false
  }

  if (typeof self !== "undefined" && "crossOriginIsolated" in self) {
    return Boolean(self.crossOriginIsolated)
  }

  return true
}

const moduleCache = new Map<string, Promise<WasmEncoderModule>>()

async function initVariantModule(variant: WasmModuleVariantSpec): Promise<WasmEncoderModule> {
  const wasmUrl = resolveEngineWasmUrl(variant.wasmFile)
  const mainScriptUrl = resolveEngineWasmUrl(variant.jsFile)
  const runtimeModule = resolveEngineWasmFactoryModule(variant.jsFile)
  const loadedModule =
    runtimeModule ??
    (await import(/* webpackIgnore: true */ /* @vite-ignore */ mainScriptUrl))
  const initFactory = unwrapEngineWasmFactoryModule<WasmEncoderModule>(loadedModule, variant.jsFile)

  return (await initFactory({
    mainScriptUrlOrBlob: mainScriptUrl,
    locateFile: (path: string) => {
      const normalized = path.split("/").pop() || path
      if (normalized.endsWith(".wasm")) {
        return normalized === variant.wasmFile ? wasmUrl : resolveEngineWasmUrl(normalized)
      }
      if (normalized.endsWith(".worker.js") || normalized.endsWith(".worker.mjs")) {
        return resolveEngineWasmUrl(normalized)
      }
      return path
    }
  })) as WasmEncoderModule
}

/**
 * Loads and caches a WASM encoder module, automatically trying the preferred SIMD/MT variant
 * first and falling back to the single-threaded baseline variant if initialization fails.
 */
export async function getCachedWasmEncoderModule(
  cacheKey: string,
  selectVariant: () => {
    primary: WasmModuleVariantSpec
    fallback?: WasmModuleVariantSpec
  }
): Promise<WasmEncoderModule> {
  const cached = moduleCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const { primary, fallback } = selectVariant()
  const loadPromise = initVariantModule(primary).catch(async (primaryError) => {
    if (!fallback || (fallback.jsFile === primary.jsFile && fallback.wasmFile === primary.wasmFile)) {
      moduleCache.delete(cacheKey)
      throw primaryError
    }

    try {
      return await initVariantModule(fallback)
    } catch (fallbackError) {
      moduleCache.delete(cacheKey)
      throw fallbackError
    }
  })

  moduleCache.set(cacheKey, loadPromise)
  return loadPromise
}

export const ENGINE_WASM_VARIANTS = {
  avif: () => ({
    primary: supportsWasmThreads()
      ? { jsFile: "avif_enc_mt.js", wasmFile: "avif_enc_mt.wasm" }
      : { jsFile: "avif_enc.js", wasmFile: "avif_enc.wasm" },
    fallback: { jsFile: "avif_enc.js", wasmFile: "avif_enc.wasm" }
  }),
  jxl: () => ({
    primary: supportsWasmThreads() && supportsWasmSimd()
      ? { jsFile: "jxl_enc_mt_simd.js", wasmFile: "jxl_enc_mt_simd.wasm" }
      : { jsFile: "jxl_enc.js", wasmFile: "jxl_enc.wasm" },
    fallback: { jsFile: "jxl_enc.js", wasmFile: "jxl_enc.wasm" }
  }),
  webp: () => ({
    primary: supportsWasmSimd()
      ? { jsFile: "webp_enc_simd.js", wasmFile: "webp_enc_simd.wasm" }
      : { jsFile: "webp_enc.js", wasmFile: "webp_enc.wasm" },
    fallback: { jsFile: "webp_enc.js", wasmFile: "webp_enc.wasm" }
  }),
  mozjpeg: () => ({
    primary: { jsFile: "mozjpeg_enc.js", wasmFile: "mozjpeg_enc.wasm" }
  })
} as const
