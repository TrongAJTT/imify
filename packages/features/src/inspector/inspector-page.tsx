"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pipette, Trash2 } from "lucide-react";
import { inspectImage, type InspectorResult } from "./index";
import { formatFileSize } from "./format-utils";
import { useInspectorStore } from "@imify/stores/stores/inspector-store";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { Button, MutedText } from "@imify/ui";
import { useClipboardImageIntake } from "../shared/use-clipboard-image-intake";
import { consumePendingToolFile } from "../shared/workspace-file-handoff";
import { useTranslation } from "@imify/i18n";
import {
  sanitizeFile,
  decodeFileToImageSource,
} from "../shared/image-file-utils";

export interface SharedInspectorRenderProps {
  file: File | null;
  bitmap: ImageBitmap | null;
  imageUrl: string | null;
  result: InspectorResult | null;
  isAnalyzing: boolean;
  error: string | null;
  onLoadFile: (file: File) => Promise<void>;
  onClear: () => void;
  onOptimizeNow: (recommendedFormat?: "mozjpeg" | "webp" | "avif") => void;
}

interface SharedInspectorPageProps {
  onOptimizeIntent?: (file: File) => void;
  onOpenSingleProcessor?: () => void;
  renderWorkspace: (props: SharedInspectorRenderProps) => ReactNode;
}

export function SharedInspectorPage({
  onOptimizeIntent,
  onOpenSingleProcessor,
  renderWorkspace,
}: SharedInspectorPageProps) {
  const { t } = useTranslation("inspector");
  const [file, setFile] = useState<File | null>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [result, setResult] = useState<InspectorResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paletteCount = useInspectorStore((s) => s.paletteCount);
  const setVisualAnalysisDialogOpen = useInspectorStore(
    (s) => s.setVisualAnalysisDialogOpen,
  );
  const setTargetFormat = useBatchStore((s) => s.setTargetFormat);
  const prevUrlRef = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    if (prevUrlRef.current) {
      URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = null;
    }
    if (bitmap) bitmap.close();
  }, [bitmap]);

  const handleLoadFile = useCallback(
    async (rawFile: File) => {
      cleanup();
      setError(null);
      setResult(null);
      setIsAnalyzing(true);
      try {
        const sanitized = await sanitizeFile(rawFile);
        const img = await decodeFileToImageSource(sanitized);
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Cannot get 2D context for safe ImageBitmap");
        ctx.drawImage(img, 0, 0);
        const bmp = await createImageBitmap(canvas);

        const buf = await sanitized.arrayBuffer();
        const url = URL.createObjectURL(sanitized);
        prevUrlRef.current = url;
        setFile(sanitized);
        setBitmap(bmp);
        setImageUrl(url);
        const inspectionResult = await inspectImage(sanitized, bmp, buf, {
          paletteCount,
        });
        setResult(inspectionResult);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("failedAnalyze"));
        setFile(null);
        setBitmap(null);
        setImageUrl(null);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [cleanup, paletteCount],
  );

  const handleClear = useCallback(() => {
    cleanup();
    setFile(null);
    setBitmap(null);
    setImageUrl(null);
    setResult(null);
    setError(null);
  }, [cleanup]);

  useEffect(
    () => () => {
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    },
    [],
  );

  useEffect(() => {
    const pending = consumePendingToolFile("inspector");
    if (pending) {
      void handleLoadFile(pending);
    }
    // Run once on mount to consume any queued handoff image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useClipboardImageIntake({
    mode: "single",
    onImages: (files) => {
      if (files[0]) void handleLoadFile(files[0]);
    },
    onFetchStart: () => setIsAnalyzing(true),
    onFetchEnd: () => setIsAnalyzing(false),
    onError: (msg) => setError(msg),
    enabled: !file,
  });

  useEffect(() => {
    const reanalyze = async () => {
      if (!file || !bitmap || !result) return;
      setIsAnalyzing(true);
      try {
        const buf = await file.arrayBuffer();
        const inspectionResult = await inspectImage(file, bitmap, buf, {
          paletteCount,
        });
        setResult(inspectionResult);
      } finally {
        setIsAnalyzing(false);
      }
    };
    void reanalyze();
  }, [paletteCount]);

  const handleOptimizeNow = useCallback(
    (recommendedFormat?: "mozjpeg" | "webp" | "avif") => {
      if (!file) return;
      onOptimizeIntent?.(file);
      if (recommendedFormat) setTargetFormat(recommendedFormat);
      onOpenSingleProcessor?.();
    },
    [file, onOpenSingleProcessor, onOptimizeIntent, setTargetFormat],
  );

  return (
    <div className="p-0">
      {file ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {file.name}
              </span>
              {result?.color.iccProfile ? (
                <span className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {result.color.colorSpace}
                </span>
              ) : null}
            </div>
            {result && !isAnalyzing ? (
              <MutedText className="mt-0.5 text-xs tabular-nums">
                {result.basic.format} &middot; {result.dimensions.width} &times;{" "}
                {result.dimensions.height} px &middot;{" "}
                {formatFileSize(result.basic.fileSize)} &middot;{" "}
                {t("metadataTagsCount", { count: result.exifEntries.length })}
              </MutedText>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {result && !isAnalyzing ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setVisualAnalysisDialogOpen(true)}
              >
                <Pipette size={13} />
                {t("inspectPixels")}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              onClick={handleClear}
              disabled={isAnalyzing}
            >
              <Trash2 size={13} />
              {t("clear")}
            </Button>
          </div>
        </div>
      ) : null}
      {renderWorkspace({
        file,
        bitmap,
        imageUrl,
        result,
        isAnalyzing,
        error,
        onLoadFile: handleLoadFile,
        onClear: handleClear,
        onOptimizeNow: handleOptimizeNow,
      })}
    </div>
  );
}
