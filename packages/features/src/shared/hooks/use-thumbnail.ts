import { useEffect, useRef, useState } from "react";

const THUMBNAIL_MAX_WIDTH = 200;
const THUMBNAIL_QUALITY = 0.6;
const MAX_THUMBNAIL_CONCURRENCY = 2;

let activeThumbnailJobs = 0;
const pendingThumbnailQueue: Array<() => void> = [];

function runWithThumbnailLimit<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeThumbnailJobs += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeThumbnailJobs = Math.max(0, activeThumbnailJobs - 1);
          const next = pendingThumbnailQueue.shift();
          if (next) {
            next();
          }
        });
    };

    if (activeThumbnailJobs < MAX_THUMBNAIL_CONCURRENCY) {
      start();
    } else {
      pendingThumbnailQueue.push(start);
    }
  });
}

async function generateThumbnailBlob(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/")) {
    return null;
  }
  return runWithThumbnailLimit(async () => {
    let bitmap: ImageBitmap | null = null;
    let canvas: OffscreenCanvas | null = null;
    try {
      bitmap = await createImageBitmap(file, {
        resizeWidth: THUMBNAIL_MAX_WIDTH,
        resizeQuality: "low",
      });
      // Enforce explicit target scale in case a WebView (e.g., WebKitGTK) ignores resizeWidth.
      const scale =
        bitmap.width > THUMBNAIL_MAX_WIDTH
          ? THUMBNAIL_MAX_WIDTH / bitmap.width
          : 1;
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));
      canvas = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return null;
      }
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      bitmap.close();
      bitmap = null;
      return await canvas.convertToBlob({
        type: "image/jpeg",
        quality: THUMBNAIL_QUALITY,
      });
    } catch {
      return null;
    } finally {
      bitmap?.close();
      if (canvas) {
        try {
          canvas.width = 0;
          canvas.height = 0;
        } catch {
          // ignore
        }
      }
    }
  });
}

export interface UseThumbnailOptions {
  enabled?: boolean;
}

export function useThumbnail(
  file: File | null,
  options: UseThumbnailOptions = {},
) {
  const { enabled = true } = options;
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const generatedForFileRef = useRef<File | null>(null);

  useEffect(() => {
    if (!file) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      generatedForFileRef.current = null;
      setThumbnail(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    if (generatedForFileRef.current !== file) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      generatedForFileRef.current = null;
      setThumbnail(null);
      setError(null);
    }

    if (!enabled || generatedForFileRef.current === file) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setError(null);

    generateThumbnailBlob(file)
      .then((blob) => {
        if (!isMounted) {
          return;
        }

        const resolvedUrl = blob
          ? URL.createObjectURL(blob)
          : URL.createObjectURL(file);
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
        }
        objectUrlRef.current = resolvedUrl;
        generatedForFileRef.current = file;
        setThumbnail(resolvedUrl);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!isMounted) {
          return;
        }
        const fallbackUrl = URL.createObjectURL(file);
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
        }
        objectUrlRef.current = fallbackUrl;
        generatedForFileRef.current = file;
        setThumbnail(fallbackUrl);
        setError(
          err instanceof Error
            ? err
            : new Error("Failed to generate thumbnail"),
        );
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [enabled, file]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  return { thumbnail, isLoading, error };
}
