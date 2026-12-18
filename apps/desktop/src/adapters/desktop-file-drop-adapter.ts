import { Events } from "@wailsio/runtime";
import { BridgeService } from "../bindings/github.com/imify/desktop";

interface DesktopFilesDroppedEventData {
  files?: string[];
  x?: number;
  y?: number;
}

const DUPLICATE_DOM_DROP_WINDOW_MS = 350;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function createSyntheticDropEvent(
  dataTransfer: DataTransfer,
  x: number,
  y: number,
): DragEvent {
  const event = new DragEvent("drop", {
    bubbles: true,
    cancelable: true,
    dataTransfer,
    clientX: x,
    clientY: y,
  });

  // Some WebKit/WebView builds ignore the DragEventInit.dataTransfer field.
  if (!event.dataTransfer || event.dataTransfer.files.length === 0) {
    Object.defineProperty(event, "dataTransfer", {
      value: dataTransfer,
      configurable: true,
    });
  }

  return event;
}

function resolveDropTarget(x: number, y: number): Element {
  const clampedX = Math.max(0, Math.min(window.innerWidth - 1, Math.round(x)));
  const clampedY = Math.max(0, Math.min(window.innerHeight - 1, Math.round(y)));

  return (
    document.elementFromPoint(clampedX, clampedY) ??
    document.querySelector("[data-file-drop-target]") ??
    document.body
  );
}

export function installDesktopFileDropAdapter(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  let lastTrustedDomDropAt = 0;
  let disposed = false;

  const handleDomDropCapture = (event: DragEvent) => {
    if (event.isTrusted && event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      lastTrustedDomDropAt = Date.now();
    }
  };

  document.addEventListener("drop", handleDomDropCapture, true);

  const unsubscribeWails = Events.On("imify:files-dropped", async (wailsEvent) => {
    if (disposed) return;

    // On platforms where the WebView already delivers trusted DOM Drop events with files
    // (e.g. Windows WebView2), skip synthetic dispatch to avoid double-importing.
    if (Date.now() - lastTrustedDomDropAt < DUPLICATE_DOM_DROP_WINDOW_MS) {
      return;
    }

    const payload = (wailsEvent?.data ?? {}) as DesktopFilesDroppedEventData;
    const paths = Array.isArray(payload.files)
      ? payload.files.filter((p): p is string => typeof p === "string" && p.length > 0)
      : [];

    if (paths.length === 0) {
      return;
    }

    try {
      const filePayloads = await BridgeService.ReadFilesBase64(paths);
      if (disposed || !filePayloads || filePayloads.length === 0) {
        return;
      }

      const dataTransfer = new DataTransfer();
      for (const item of filePayloads) {
        const bytes = base64ToUint8Array(item.dataBase64);
        const file = new File([bytes], item.name, {
          type: item.mimeType || "application/octet-stream",
        });
        dataTransfer.items.add(file);
      }

      if (dataTransfer.files.length === 0) {
        return;
      }

      const x = typeof payload.x === "number" ? payload.x : window.innerWidth / 2;
      const y = typeof payload.y === "number" ? payload.y : window.innerHeight / 2;
      const target = resolveDropTarget(x, y);
      const syntheticDrop = createSyntheticDropEvent(dataTransfer, x, y);
      target.dispatchEvent(syntheticDrop);
    } catch {
      // Ignore transient OS read failures so the UI remains responsive.
    }
  });

  return () => {
    disposed = true;
    document.removeEventListener("drop", handleDomDropCapture, true);
    unsubscribeWails();
  };
}
