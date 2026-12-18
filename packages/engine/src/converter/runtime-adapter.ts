export interface EngineRuntimeAdapter {
  resolveWasmUrl?: (fileName: string) => string
  createWasmWorker?: () => Worker
  createConversionWorker?: () => Worker
  createPackagerWorker?: () => Worker
  createSplitterWorker?: () => Worker
  getWasmFactoryModule?: (fileName: string) => unknown
  getWasmNamedModule?: (fileName: string) => unknown
  useWasmWorkers?: boolean
}

let activeEngineRuntimeAdapter: EngineRuntimeAdapter | null = null

export function registerEngineRuntimeAdapter(adapter: EngineRuntimeAdapter): void {
  activeEngineRuntimeAdapter = adapter
}

export function getEngineRuntimeAdapter(): EngineRuntimeAdapter | null {
  return activeEngineRuntimeAdapter
}

function resolvePathAgainstLocation(assetPath: string): string | null {
  if (typeof location === "undefined") {
    return null
  }
  if (location.origin && location.origin !== "null") {
    return `${location.origin}${assetPath}`
  }
  if (location.href) {
    const baseHref = location.href.startsWith("blob:")
      ? location.href.slice(5)
      : location.href
    try {
      return new URL(assetPath, baseHref).href
    } catch {
      return null
    }
  }
  return null
}

export function resolveEngineWasmUrl(fileName: string): string {
  const resolved = activeEngineRuntimeAdapter?.resolveWasmUrl?.(fileName)
  if (resolved) {
    if (resolved.startsWith("/")) {
      return resolvePathAgainstLocation(resolved) ?? resolved
    }
    return resolved
  }

  const locationResolved = resolvePathAgainstLocation(`/assets/wasm/${fileName}`)
  if (locationResolved) {
    return locationResolved
  }

  return new URL(`../../assets/wasm/${fileName}`, import.meta.url).toString()
}

export function createEngineWasmWorker(): Worker {
  if (!activeEngineRuntimeAdapter?.createWasmWorker) {
    throw new Error("Engine runtime adapter is missing createWasmWorker")
  }
  return activeEngineRuntimeAdapter.createWasmWorker()
}

export function createEngineConversionWorker(): Worker {
  if (!activeEngineRuntimeAdapter?.createConversionWorker) {
    throw new Error("Engine runtime adapter is missing createConversionWorker")
  }
  return activeEngineRuntimeAdapter.createConversionWorker()
}

export function createEnginePackagerWorker(): Worker | null {
  if (!activeEngineRuntimeAdapter?.createPackagerWorker || typeof Worker !== "function") {
    return null
  }
  return activeEngineRuntimeAdapter.createPackagerWorker()
}

export function createEngineSplitterWorker(): Worker | null {
  if (!activeEngineRuntimeAdapter?.createSplitterWorker || typeof Worker !== "function") {
    return null
  }
  return activeEngineRuntimeAdapter.createSplitterWorker()
}

export function resolveEngineWasmFactoryModule(fileName: string): unknown | null {
  return activeEngineRuntimeAdapter?.getWasmFactoryModule?.(fileName) ?? null
}

export function resolveEngineWasmNamedModule(fileName: string): unknown | null {
  return activeEngineRuntimeAdapter?.getWasmNamedModule?.(fileName) ?? null
}

export function unwrapEngineWasmFactoryModule<TModule>(
  moduleOrFactory: unknown,
  fileName: string
): (options: Record<string, unknown>) => Promise<TModule> {
  const candidate =
    typeof moduleOrFactory === "function"
      ? moduleOrFactory
      : (moduleOrFactory as { default?: unknown })?.default

  if (typeof candidate !== "function") {
    throw new Error(`WASM factory module is unavailable: ${fileName}`)
  }

  return candidate as (options: Record<string, unknown>) => Promise<TModule>
}

export function shouldUseEngineWasmWorkers(): boolean {
  return activeEngineRuntimeAdapter?.useWasmWorkers ?? true
}
