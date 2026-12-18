import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversionProgressPayload } from "@imify/core/types";
import {
  createWorkerUpscalerDriver,
  getUpscalerDriver,
  type AiProgressEvent,
  type UpscalerDriver,
} from "@imify/engine/ai";
import { useTranslation } from "@imify/i18n";
import { toast } from "@imify/stores";
import { IMAGE_UPSCALER_MODELS, resolveHuggingFaceRepoId } from "./models";
import {
  FEATURE_MEDIA_ASSET_PATHS,
  resolveFeatureMediaAssetUrl,
} from "../shared/media-assets";

export interface UseImageUpscalerOptions {
  modelId?: string;
  variantId?: string;
  scaleFactor?: number;
  denoiseLevel?: number;
  processingMode?: "fast" | "safe";
  onSuccess?: (result: ImageData) => void;
  onError?: (error: string) => void;
  unloadAfterSuccess?: boolean;
}

export function useImageUpscaler(options: UseImageUpscalerOptions = {}) {
  const { t } = useTranslation("upscaler");
  const {
    modelId = "swin2sr_lightweight",
    variantId = "quantized",
    scaleFactor = 2,
    denoiseLevel = 0,
    processingMode = "safe",
    unloadAfterSuccess = false,
  } = options;
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPayload, setProgressPayload] =
    useState<ConversionProgressPayload | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const localDriverRef = useRef<UpscalerDriver | null>(null);

  const disposeLocalDriver = useCallback(() => {
    if (localDriverRef.current) {
      localDriverRef.current.dispose?.();
      localDriverRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => disposeLocalDriver();
  }, [disposeLocalDriver]);

  const mapProgress = useCallback(
    (event: AiProgressEvent): ConversionProgressPayload => {
      if (event.status === "initiate") {
        return {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "processing",
          percent: 0,
          message: t("progress.initializing", { file: event.file }),
        };
      }
      if (event.status === "progress") {
        return {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "processing",
          percent: event.progress ?? 0,
          message: t("progress.downloading", {
            progress: Math.round(event.progress ?? 0),
          }),
        };
      }
      if (event.status === "done") {
        return {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "processing",
          percent: 100,
          message: t("progress.loaded", { file: event.file }),
        };
      }
      if (event.status === "ready") {
        return {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "processing",
          percent: 100,
          message: t("progress.modelReady"),
        };
      }
      return {
        id: "image-upscaler-task",
        fileName: t("progress.taskName"),
        status: "processing",
        percent: event.percent ?? 50,
        message: event.message ?? t("progress.preparingPipeline"),
      };
    },
    [t],
  );

  const upscaleImage = useCallback(
    async (image: string | ArrayBuffer | Uint8Array) => {
      const driver =
        getUpscalerDriver() ??
        (localDriverRef.current ??= createWorkerUpscalerDriver(
          () =>
            new Worker(
              new URL("./image-upscaler.worker.ts", import.meta.url),
              { type: "module" },
            ),
        ));

      setIsProcessing(true);
      setProgressPayload({
        id: "image-upscaler-task",
        fileName: t("progress.taskName"),
        status: "processing",
        percent: 0,
        message: t("progress.preparingPipeline"),
      });

      const modelMeta = IMAGE_UPSCALER_MODELS.find((m) => m.id === modelId);
      const variantMeta =
        modelMeta?.variants.find((v) => v.id === variantId) ||
        modelMeta?.variants[0];

      const resolvedRepoId = resolveHuggingFaceRepoId(modelId);
      const wasmPaths = {
        "ort-wasm-simd-threaded.wasm": resolveFeatureMediaAssetUrl(
          FEATURE_MEDIA_ASSET_PATHS.ai.onnxWasm,
        ),
        "ort-wasm-simd-threaded.mjs": resolveFeatureMediaAssetUrl(
          FEATURE_MEDIA_ASSET_PATHS.ai.onnxMjs,
        ),
        "ort-wasm-simd-threaded.asyncify.wasm": resolveFeatureMediaAssetUrl(
          FEATURE_MEDIA_ASSET_PATHS.ai.onnxWasmAsyncify,
        ),
        "ort-wasm-simd-threaded.asyncify.mjs": resolveFeatureMediaAssetUrl(
          FEATURE_MEDIA_ASSET_PATHS.ai.onnxMjsAsyncify,
        ),
      };

      try {
        const resultImageData = await driver.run(
          {
            image,
            modelId: resolvedRepoId,
            scaleFactor,
            denoiseLevel,
            processingMode,
            dtype: variantMeta?.dtype,
            quantized: variantMeta?.quantized,
            wasmPaths,
          },
          (event) => {
            const payload = mapProgress(event);
            setProgressPayload(payload);
            toast.progress(payload);
          },
        );

        setIsProcessing(false);
        const successPayload: ConversionProgressPayload = {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "success",
          percent: 100,
          message: t("progress.upscaledSuccess"),
        };
        setProgressPayload(successPayload);
        toast.progress(successPayload);
        optionsRef.current.onSuccess?.(resultImageData);

        if (unloadAfterSuccess || optionsRef.current.unloadAfterSuccess) {
          disposeLocalDriver();
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : t("progress.workerFailed");
        setIsProcessing(false);
        const errorPayload: ConversionProgressPayload = {
          id: "image-upscaler-task",
          fileName: t("progress.taskName"),
          status: "error",
          percent: 100,
          message,
        };
        setProgressPayload(errorPayload);
        toast.progress(errorPayload);
        optionsRef.current.onError?.(message);
      }
    },
    [
      modelId,
      variantId,
      scaleFactor,
      denoiseLevel,
      processingMode,
      unloadAfterSuccess,
      t,
      mapProgress,
      disposeLocalDriver,
    ],
  );

  return {
    upscaleImage,
    isProcessing,
    progressPayload,
  };
}
