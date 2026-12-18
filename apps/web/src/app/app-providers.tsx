"use client";

import {
  WEB_CAPABILITIES,
  registerPlatformCapabilities,
} from "@imify/core/platform-capabilities";
import { registerStorageAdapter } from "@imify/core/storage-adapter";
import { registerEngineRuntimeAdapter } from "@imify/engine/converter/runtime-adapter";
import { setPreviewWorkerFactory } from "@imify/engine/converter/preview-worker-client";
import { getDevModeEnabled } from "@imify/features/dev-mode/dev-mode-store";
import {
  ensureRuntimeLogCaptureInstalled,
  setRuntimeLogCaptureEnabled,
} from "@imify/features/dev-mode/runtime-log-collector";
import { initI18n } from "@imify/i18n";
import { GlobalModalsHost } from "@imify/features/shared/global-modals-host";
import { localStorageAdapter } from "../adapters/local-storage-adapter";

interface AppProvidersProps {
  children: React.ReactNode;
}

let adaptersRegistered = false;

function canAccessLocalStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const probeKey = "__imify_web_storage_probe__";
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function ensureWebAdaptersRegistered(): void {
  if (!canAccessLocalStorage() || adaptersRegistered) {
    return;
  }

  try {
    registerPlatformCapabilities(WEB_CAPABILITIES);
    registerStorageAdapter(localStorageAdapter);
    registerEngineRuntimeAdapter({
      resolveWasmUrl: (fileName) =>
        `${window.location.origin}/assets/wasm/${fileName}`,
      createWasmWorker: () =>
        new Worker(
          new URL(
            "@imify/engine/converter/wasm-encode.worker",
            import.meta.url,
          ),
          {
            type: "module",
          },
        ),
      createConversionWorker: () =>
        new Worker(
          new URL("@imify/engine/converter/conversion.worker", import.meta.url),
          {
            type: "module",
          },
        ),
      createPackagerWorker: () =>
        new Worker(
          new URL(
            "@imify/features/processor/batch/workers/packager.worker",
            import.meta.url,
          ),
          {
            type: "module",
          },
        ),
      createSplitterWorker: () =>
        new Worker(
          new URL("@imify/engine/splitter/splitter.worker", import.meta.url),
          {
            type: "module",
          },
        ),
    });
    setPreviewWorkerFactory(
      () =>
        new Worker(
          new URL("@imify/engine/converter/preview.worker", import.meta.url),
          {
            type: "module",
          },
        ),
    );
    adaptersRegistered = true;
  } catch {
    // Keep UI rendering even if storage/runtime adapters are unavailable.
  }
}

if (typeof window !== "undefined") {
  ensureWebAdaptersRegistered();
  ensureRuntimeLogCaptureInstalled();
  setRuntimeLogCaptureEnabled(getDevModeEnabled());
  initI18n();
}

export function AppProviders({ children }: AppProvidersProps) {
  ensureWebAdaptersRegistered();
  ensureRuntimeLogCaptureInstalled();
  setRuntimeLogCaptureEnabled(getDevModeEnabled());
  initI18n();
  return (
    <>
      {children}
      <GlobalModalsHost />
    </>
  );
}
