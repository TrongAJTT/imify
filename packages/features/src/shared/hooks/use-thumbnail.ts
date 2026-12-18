import { useEffect, useRef, useState } from "react";

const THUMBNAIL_MAX_WIDTH = 200;
const THUMBNAIL_QUALITY = 0.6;

async function generateThumbnailBlob(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/")) {
    return null;
  }
  try {
    const bitmap = await createImageBitmap(file, {
      resizeWidth: THUMBNAIL_MAX_WIDTH,
      resizeQuality: "low",
    });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: THUMBNAIL_QUALITY,
    });
    return blob;
  } catch {
    return null;
  }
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
