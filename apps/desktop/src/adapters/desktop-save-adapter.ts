import { registerFileSaveAdapter } from "@imify/core/download-utils";
import { BridgeService } from "../bindings/github.com/imify/desktop";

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
  });
}
