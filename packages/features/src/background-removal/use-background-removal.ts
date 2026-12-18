import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversionProgressPayload } from "@imify/core/types";
import {
  createWorkerBackgroundRemovalDriver,
  getBackgroundRemovalDriver,
  type AiProgressEvent,
  type BackgroundRemovalDriver,
} from "@imify/engine/ai";
import { toast } from "@imify/stores";
import { BACKGROUND_REMOVAL_MODELS } from "./models";
import {
  FEATURE_MEDIA_ASSET_PATHS,
  resolveFeatureMediaAssetUrl,
} from "../shared/media-assets";

export interface UseBackgroundRemovalOptions {
  modelId?: string;
  variantId?: string;
  onSuccess?: (result: any) => void;
  onError?: (error: string) => void;
  unloadAfterSuccess?: boolean;
}

function mapProgressToToast(event: AiProgressEvent): ConversionProgressPayload {
  if (event.status === "initiate") {
    return {
      id: "bg-remover-task",
      fileName: "Background Removal",
      status: "processing",
      percent: 0,
      message: `Initializing ${event.file ?? "model"}...`,
    };
  }
  if (event.status === "progress") {
    const progress = typeof event.progress === "number" ? event.progress : 0;
    return {
      id: "bg-remover-task",
      fileName: "Background Removal",
      status: "processing",
      percent: progress,
      message: `Downloading model: ${Math.round(progress)}%`,
    };
  }
  if (event.status === "done") {
    return {
      id: "bg-remover-task",
      fileName: "Background Removal",
      status: "processing",
      percent: 100,
      message: `Loaded ${event.file ?? "model"}`,
    };
  }
  if (event.status === "ready") {
    return {
      id: "bg-remover-task",
      fileName: "Background Removal",
      status: "processing",
      percent: 100,
      message: "AI Model Ready",
    };
  }
  return {
    id: "bg-remover-task",
    fileName: "Background Removal",
    status: "processing",
    percent: event.percent ?? 50,
    message: event.message ?? "Processing...",
  };
}

export function useBackgroundRemoval(options: UseBackgroundRemovalOptions = {}) {
  const {
    modelId = "onnx-community/ormbg-ONNX",
    variantId = "fp16",
    unloadAfterSuccess = false,
  } = options;
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPayload, setProgressPayload] =
    useState<ConversionProgressPayload | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const localDriverRef = useRef<BackgroundRemovalDriver | null>(null);

  const disposeLocalDriver = useCallback(() => {
    if (localDriverRef.current) {
      localDriverRef.current.dispose?.();
      localDriverRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => disposeLocalDriver();
  }, [disposeLocalDriver]);

  const removeBackground = useCallback(
    async (image: string | ArrayBuffer | Uint8Array) => {
      const driver =
        getBackgroundRemovalDriver() ??
        (localDriverRef.current ??= createWorkerBackgroundRemovalDriver(
          () =>
            new Worker(
              new URL("./background-removal.worker.ts", import.meta.url),
              { type: "module" },
            ),
        ));

      setIsProcessing(true);
      setProgressPayload({
        id: "bg-remover-task",
        fileName: "Background Removal",
        status: "processing",
        percent: 0,
        message: "Preparing AI pipeline...",
      });

      const modelMeta = BACKGROUND_REMOVAL_MODELS.find((m) => m.id === modelId);
      const variantMeta =
        modelMeta?.variants.find((v) => v.id === variantId) ||
        modelMeta?.variants[0];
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
        const output = await driver.run(
          {
            image,
            modelId,
            dtype: variantMeta?.dtype,
            quantized: variantMeta?.quantized,
            wasmPaths,
          },
          (event) => {
            const payload = mapProgressToToast(event);
            setProgressPayload(payload);
            toast.progress(payload);
          },
        );

        setIsProcessing(false);
        const successPayload: ConversionProgressPayload = {
          id: "bg-remover-task",
          fileName: "Background Removal",
          status: "success",
          percent: 100,
          message: "Background removed successfully",
        };
        setProgressPayload(successPayload);
        toast.progress(successPayload);
        optionsRef.current.onSuccess?.(output);

        if (unloadAfterSuccess || optionsRef.current.unloadAfterSuccess) {
          disposeLocalDriver();
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "AI Worker failed. Please refresh.";
        setIsProcessing(false);
        const errorPayload: ConversionProgressPayload = {
          id: "bg-remover-task",
          fileName: "Background Removal",
          status: "error",
          percent: 100,
          message,
        };
        setProgressPayload(errorPayload);
        toast.progress(errorPayload);
        optionsRef.current.onError?.(message);
      }
    },
    [modelId, variantId, unloadAfterSuccess, disposeLocalDriver],
  );

  return {
    removeBackground,
    isProcessing,
    progressPayload,
  };
}
