import {
  DESKTOP_CAPABILITIES,
  registerPlatformCapabilities,
} from "@imify/core/platform-capabilities";
import { setPreviewWorkerFactory } from "@imify/engine/converter/preview-worker-client";
import { registerEngineRuntimeAdapter } from "@imify/engine/converter/runtime-adapter";
import WasmEncodeWorker from "@imify/engine/converter/wasm-encode.worker?worker";
import ConversionWorker from "@imify/engine/converter/conversion.worker?worker";
import PreviewWorker from "@imify/engine/converter/preview.worker?worker";

export function bootstrapDesktopEngine(): void {
  registerPlatformCapabilities(DESKTOP_CAPABILITIES);
  registerEngineRuntimeAdapter({
    resolveWasmUrl: (fileName: string) => {
      // Trong môi trường Desktop, WASM được phục vụ nội bộ qua đường dẫn assets
      return `/assets/wasm/${fileName}`;
    },
    createWasmWorker: () => new WasmEncodeWorker(),
    createConversionWorker: () => new ConversionWorker(),
    useWasmWorkers: true,
  });

  setPreviewWorkerFactory(() => new PreviewWorker());
}
