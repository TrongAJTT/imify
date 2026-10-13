import { registerEngineRuntimeAdapter } from "@imify/engine/converter/runtime-adapter";

export function bootstrapDesktopEngine(): void {
  registerEngineRuntimeAdapter({
    resolveWasmUrl: (fileName: string) => {
      // Trong môi trường Desktop, WASM được phục vụ nội bộ qua đường dẫn assets
      return `/assets/wasm/${fileName}`;
    },
    useWasmWorkers: true,
  });
}
