const ALWAYS_NATIVE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const NEVER_NATIVE_MIME_TYPES = new Set([
  "image/tiff",
  "image/tif",
  "application/tiff",
  "application/x-tiff",
]);

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  tif: "image/tiff",
  tiff: "image/tiff",
  jxl: "image/jxl",
  ico: "image/x-icon",
  svg: "image/svg+xml",
};

const mimeDecodeCache = new Map<string, boolean>();

export function resolveBlobMimeType(blob: Blob, fileNameHint?: string): string {
  const rawType = blob.type?.trim().toLowerCase() ?? "";
  if (rawType.startsWith("image/")) {
    return rawType;
  }

  if (fileNameHint) {
    const match = /\.([a-z0-9]+)$/i.exec(fileNameHint);
    if (match) {
      const mapped = EXT_TO_MIME[match[1].toLowerCase()];
      if (mapped) return mapped;
    }
  }

  return rawType;
}

export function isAndroidChromeRuntime(): boolean {
  return (
    typeof navigator !== "undefined" &&
    /Android/i.test(navigator.userAgent) &&
    /Chrome/i.test(navigator.userAgent)
  );
}

export function shouldDownscaleForRuntime(
  width: number | undefined,
  height: number | undefined,
  maxDimension: number | undefined,
): boolean {
  if (!width || !height || width <= 0 || height <= 0) {
    return false;
  }

  if (
    typeof maxDimension === "number" &&
    Number.isFinite(maxDimension) &&
    maxDimension > 0 &&
    Math.max(width, height) > maxDimension
  ) {
    return true;
  }

  // Guard against Chromium Android GPU black-texture allocation on 16MP+ images.
  if (isAndroidChromeRuntime() && width * height > 16_000_000) {
    return true;
  }

  return false;
}

async function probeImageElementDecode(blob: Blob): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return false;
  }

  return new Promise<boolean>((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new window.Image();

    const finish = (ok: boolean) => {
      URL.revokeObjectURL(objectUrl);
      resolve(ok);
    };

    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = () => finish(false);
    img.src = objectUrl;
  });
}

export async function canBrowserDecodeBlobNatively(
  blob: Blob,
  fileNameHint?: string,
): Promise<boolean> {
  const mime = resolveBlobMimeType(blob, fileNameHint);

  if (!mime) {
    return false;
  }

  if (ALWAYS_NATIVE_MIME_TYPES.has(mime)) {
    return true;
  }

  if (NEVER_NATIVE_MIME_TYPES.has(mime)) {
    return false;
  }

  const cached = mimeDecodeCache.get(mime);
  if (cached !== undefined) {
    return cached;
  }

  const supported = await probeImageElementDecode(blob);
  mimeDecodeCache.set(mime, supported);
  return supported;
}

export function resetPreviewCapabilityCache(): void {
  mimeDecodeCache.clear();
}
