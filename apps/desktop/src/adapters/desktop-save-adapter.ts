import {
  registerFileSaveAdapter,
  type DirectoryWriteResult,
} from "@imify/core/download-utils";
import { BridgeService } from "../bindings/github.com/imify/desktop";
import type { NativeCapabilities } from "../bindings/github.com/imify/desktop/models";

const DESKTOP_NATIVE_TOKEN_HEADER = "X-Imify-Native-Token";
let cachedNativeCapabilities: NativeCapabilities | null = null;

async function getDesktopNativeCapabilities(): Promise<NativeCapabilities | null> {
  if (!isWailsRuntimeAvailable()) {
    return null;
  }
  if (cachedNativeCapabilities?.httpBaseUrl && cachedNativeCapabilities?.authToken) {
    return cachedNativeCapabilities;
  }
  try {
    const info = await BridgeService.GetNativeCapabilities();
    cachedNativeCapabilities = info;
    return info;
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error("Unable to read Blob payload for native save"));
    };
    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Invalid FileReader result"));
        return;
      }
      const commaIndex = reader.result.indexOf(",");
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.readAsDataURL(blob);
  });
}

function isWailsRuntimeAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean((window as unknown as { _wails?: { environment?: unknown } })._wails?.environment)
  );
}

export async function saveBlobNative(
  blob: Blob,
  defaultName: string,
): Promise<string | null> {
  const base64 = await blobToBase64(blob);
  const savedPath = await BridgeService.SaveFileBase64(defaultName, base64);
  return savedPath ? savedPath : null;
}

export function installDesktopSaveAdapter(): () => void {
  return registerFileSaveAdapter({
    saveBlob: async (blob, filename) => {
      if (!isWailsRuntimeAvailable()) {
        return false;
      }
      await saveBlobNative(blob, filename);
      return true;
    },
    pickOutputDirectory: async () => {
      if (!isWailsRuntimeAvailable()) {
        return null;
      }
      const selected = await BridgeService.SelectDirectory();
      return selected ? selected : null;
    },
    writeBlobToDirectory: async (
      dirPath: string,
      filename: string,
      blob: Blob,
    ): Promise<DirectoryWriteResult> => {
      const info = await getDesktopNativeCapabilities();
      if (!info?.httpBaseUrl || !info.authToken) {
        throw new Error("Desktop native HTTP bridge is unavailable for folder writes");
      }

      const params = new URLSearchParams({
        dir: dirPath,
        name: filename,
      });
      const response = await fetch(
        `${info.httpBaseUrl}/write-file?${params.toString()}`,
        {
          method: "POST",
          headers: {
            [DESKTOP_NATIVE_TOKEN_HEADER]: info.authToken,
            "Content-Type": blob.type || "application/octet-stream",
          },
          body: blob,
        },
      );

      if (!response.ok) {
        throw new Error(`Native folder write failed with HTTP ${response.status}`);
      }

      return (await response.json()) as DirectoryWriteResult;
    },
  });
}
