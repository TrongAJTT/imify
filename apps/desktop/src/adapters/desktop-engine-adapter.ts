import {
  DESKTOP_CAPABILITIES,
  registerPlatformCapabilities,
} from "@imify/core/platform-capabilities";
import {
  registerNativeEngineBridge,
  type NativeEncodeRequest,
  type NativeEngineCapabilities,
  type NativeResizeRequest,
} from "@imify/engine/adaptive-router";
import { setPreviewWorkerFactory } from "@imify/engine/converter/preview-worker-client";
import { registerEngineRuntimeAdapter } from "@imify/engine/converter/runtime-adapter";
import WasmEncodeWorker from "@imify/engine/converter/wasm-encode.worker?worker";
import ConversionWorker from "@imify/engine/converter/conversion.worker?worker";
import PreviewWorker from "@imify/engine/converter/preview.worker?worker";
import PackagerWorker from "@imify/features/processor/batch/workers/packager.worker?worker";
import SplitterWorker from "@imify/engine/splitter/splitter.worker?worker";
import { BridgeService } from "../bindings/github.com/imify/desktop";
import type { NativeCapabilities } from "../bindings/github.com/imify/desktop/models";

const DESKTOP_NATIVE_TOKEN_HEADER = "X-Imify-Native-Token";

let cachedTransportInfo: NativeCapabilities | null = null;

function isWailsRuntimeActive(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean((window as unknown as { _wails?: { environment?: unknown } })._wails?.environment)
  );
}

async function fetchNativeCapabilitiesModel(): Promise<NativeCapabilities | null> {
  if (!isWailsRuntimeActive()) {
    return null;
  }
  try {
    const model = await BridgeService.GetNativeCapabilities();
    cachedTransportInfo = model;
    return model;
  } catch {
    return null;
  }
}

function toFullArrayBuffer(rgba: Uint8ClampedArray): ArrayBuffer {
  if (
    rgba.buffer instanceof ArrayBuffer &&
    rgba.byteOffset === 0 &&
    rgba.byteLength === rgba.buffer.byteLength
  ) {
    return rgba.buffer;
  }
  const copy = new Uint8Array(rgba.byteLength);
  copy.set(rgba);
  return copy.buffer;
}

export function bootstrapDesktopEngine(): void {
  registerPlatformCapabilities(DESKTOP_CAPABILITIES);
  registerEngineRuntimeAdapter({
    resolveWasmUrl: (fileName: string) => {
      // Trong môi trường Desktop, WASM được phục vụ nội bộ qua đường dẫn assets.
      // Trả về URL tuyệt đối để tránh Vite dev server gắn `?import` vào đường dẫn `/assets/wasm/*.js` trong /public.
      const assetPath = `/assets/wasm/${fileName}`;
      if (typeof window !== "undefined" && window.location) {
        if (window.location.origin && window.location.origin !== "null") {
          return `${window.location.origin}${assetPath}`;
        }
        if (window.location.href) {
          try {
            return new URL(assetPath, window.location.href).href;
          } catch {
            return assetPath;
          }
        }
      }
      return assetPath;
    },
    createWasmWorker: () => new WasmEncodeWorker(),
    createConversionWorker: () => new ConversionWorker(),
    createPackagerWorker: () => new PackagerWorker(),
    createSplitterWorker: () => new SplitterWorker(),
    useWasmWorkers: true,
  });

  setPreviewWorkerFactory(() => new PreviewWorker());

  registerNativeEngineBridge({
    async getCapabilities(): Promise<NativeEngineCapabilities> {
      const model = await fetchNativeCapabilitiesModel();
      if (!model || !model.available) {
        return {
          available: false,
          cpuCores: typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4,
          nativeCodecs: [],
          nativeResizers: [],
          nativeAiAvailable: false,
          nativeAiProviders: [],
        };
      }
      return {
        available: Boolean(model.available),
        cpuCores: model.cpuCores || 4,
        totalMemoryMb: model.totalMemoryMb > 0 ? model.totalMemoryMb : undefined,
        availableMemoryMb: model.availableMemoryMb > 0 ? model.availableMemoryMb : undefined,
        nativeCodecs: Array.isArray(model.nativeCodecs) ? model.nativeCodecs : [],
        nativeResizers: Array.isArray(model.nativeResizers) ? model.nativeResizers : [],
        nativeAiAvailable: Boolean(model.nativeAiAvailable),
        nativeAiProviders: Array.isArray(model.nativeAiProviders) ? model.nativeAiProviders : [],
      };
    },
    async resizeRaw(request: NativeResizeRequest): Promise<Uint8ClampedArray> {
      const info = cachedTransportInfo ?? (await fetchNativeCapabilitiesModel());
      if (!info?.httpBaseUrl || !info.authToken) {
        throw new Error("Desktop native HTTP bridge is unavailable");
      }

      const params = new URLSearchParams({
        srcWidth: String(Math.round(request.srcWidth)),
        srcHeight: String(Math.round(request.srcHeight)),
        dstWidth: String(Math.round(request.dstWidth)),
        dstHeight: String(Math.round(request.dstHeight)),
        algorithm: request.algorithm,
      });

      const response = await fetch(`${info.httpBaseUrl}/resize?${params.toString()}`, {
        method: "POST",
        headers: {
          [DESKTOP_NATIVE_TOKEN_HEADER]: info.authToken,
          "Content-Type": "application/octet-stream",
        },
        body: toFullArrayBuffer(request.rgba),
        signal: request.signal,
      });

      if (!response.ok) {
        throw new Error(`Native resize failed with HTTP ${response.status}`);
      }

      return new Uint8ClampedArray(await response.arrayBuffer());
    },
    async encodeRaw(request: NativeEncodeRequest): Promise<Blob> {
      const info = cachedTransportInfo ?? (await fetchNativeCapabilitiesModel());
      if (!info?.httpBaseUrl || !info.authToken) {
        throw new Error("Desktop native HTTP bridge is unavailable");
      }

      const params = new URLSearchParams({
        format: request.format,
        width: String(request.width),
        height: String(request.height),
        quality: String(Math.round(request.quality)),
        effort: String(Math.round(request.effort ?? 5)),
        lossless: request.lossless ? "1" : "0",
        sharpYuv: request.sharpYuv ? "1" : "0",
        preserveExactAlpha: request.preserveExactAlpha ? "1" : "0",
        progressive: request.progressive ? "1" : "0",
        oxipngCompression: request.oxipngCompression ? "1" : "0",
      });
      if (typeof request.nearLossless === "number" && !Number.isNaN(request.nearLossless)) {
        params.set("nearLossless", String(Math.max(0, Math.min(100, Math.round(request.nearLossless)))));
      }

      const response = await fetch(`${info.httpBaseUrl}/encode?${params.toString()}`, {
        method: "POST",
        headers: {
          [DESKTOP_NATIVE_TOKEN_HEADER]: info.authToken,
          "Content-Type": "application/octet-stream",
        },
        body: toFullArrayBuffer(request.rgba),
        signal: request.signal,
      });

      if (!response.ok) {
        throw new Error(`Native encode failed with HTTP ${response.status}`);
      }

      return response.blob();
    },
    async createPreviewUrl(blob: Blob): Promise<string> {
      const info = cachedTransportInfo ?? (await fetchNativeCapabilitiesModel());
      if (!info?.httpBaseUrl || !info.authToken) {
        return URL.createObjectURL(blob);
      }
      const response = await fetch(`${info.httpBaseUrl}/preview`, {
        method: "POST",
        headers: {
          [DESKTOP_NATIVE_TOKEN_HEADER]: info.authToken,
          "Content-Type": blob.type || "application/octet-stream",
        },
        body: blob,
      });
      if (!response.ok) {
        return URL.createObjectURL(blob);
      }
      const json = (await response.json()) as { url?: string };
      return json.url || URL.createObjectURL(blob);
    },
  });
}
