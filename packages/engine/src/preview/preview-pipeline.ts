import {
  createImageDataPreviewInWorker,
  createImagePreviewInWorker,
  isImagePreviewWorkerSupported,
} from "../converter/preview-worker-client";
import { decodeBlobToImageData } from "../image-pipeline/decode-image-data";
import { renderImageDataPreview } from "../image-pipeline/render-image-data";
import {
  canBrowserDecodeBlobNatively,
  isAndroidChromeRuntime,
  shouldDownscaleForRuntime,
} from "./runtime-capabilities";
import type {
  PreviewRenderOptions,
  PreviewRenderResult,
  PreviewSource,
  PreviewStrategy,
} from "./types";

const DEFAULT_PREVIEW_MAX_DIMENSION = 3072;

const directUrlStrategy: PreviewStrategy = {
  id: "direct-url",
  priority: 100,
  canHandle(source) {
    return source.kind === "url" && Boolean(source.url);
  },
  async render(source) {
    if (source.kind !== "url") {
      throw new Error("Invalid source kind for direct-url strategy");
    }
    return {
      objectUrl: source.url,
      ownsObjectUrl: false,
      width: source.width ?? 0,
      height: source.height ?? 0,
      fidelity: "exact",
      strategyId: "direct-url",
    };
  },
};

const directBlobStrategy: PreviewStrategy = {
  id: "direct-blob",
  priority: 90,
  async canHandle(source, options) {
    if (source.kind !== "blob") return false;
    if (
      shouldDownscaleForRuntime(
        source.width,
        source.height,
        options.maxDimension,
      )
    ) {
      return false;
    }
    return canBrowserDecodeBlobNatively(source.blob, source.fileNameHint);
  },
  async render(source) {
    if (source.kind !== "blob") {
      throw new Error("Invalid source kind for direct-blob strategy");
    }
    return {
      objectUrl: URL.createObjectURL(source.blob),
      ownsObjectUrl: true,
      width: source.width ?? 0,
      height: source.height ?? 0,
      fidelity: "exact",
      strategyId: "direct-blob",
    };
  },
};

const imageDataWorkerStrategy: PreviewStrategy = {
  id: "imagedata-worker",
  priority: 70,
  canHandle(source) {
    if (source.kind !== "image-data") return false;
    if (!isImagePreviewWorkerSupported()) return false;
    const pixelCount = source.imageData.width * source.imageData.height;
    return !(isAndroidChromeRuntime() && pixelCount > 1_500_000);
  },
  async render(source, options) {
    if (source.kind !== "image-data") {
      throw new Error("Invalid source kind for imagedata-worker strategy");
    }
    const maxDimension = options.maxDimension ?? DEFAULT_PREVIEW_MAX_DIMENSION;
    const workerResult = await createImageDataPreviewInWorker(
      source.imageData,
      maxDimension,
    );
    return {
      objectUrl: URL.createObjectURL(workerResult.previewBlob),
      ownsObjectUrl: true,
      width: workerResult.previewWidth,
      height: workerResult.previewHeight,
      fidelity: workerResult.wasDownscaled ? "downscaled" : "exact",
      strategyId: "imagedata-worker",
    };
  },
};

const imageDataMainThreadStrategy: PreviewStrategy = {
  id: "imagedata-mainthread",
  priority: 50,
  canHandle(source) {
    return source.kind === "image-data";
  },
  async render(source, options) {
    if (source.kind !== "image-data") {
      throw new Error("Invalid source kind for imagedata-mainthread strategy");
    }
    const maxDimension = options.maxDimension ?? DEFAULT_PREVIEW_MAX_DIMENSION;
    const rendered = await renderImageDataPreview(source.imageData, {
      preferredMimeType: "image/png",
      maxDimension,
      fallbackMimeTypes: ["image/png"],
    });
    const wasDownscaled =
      rendered.width < source.imageData.width ||
      rendered.height < source.imageData.height;
    return {
      objectUrl: rendered.objectUrl,
      ownsObjectUrl: true,
      width: rendered.width,
      height: rendered.height,
      fidelity: wasDownscaled ? "downscaled" : "exact",
      strategyId: "imagedata-mainthread",
    };
  },
};

function createBlobFallbackStrategy(pipeline: PreviewPipeline): PreviewStrategy {
  return {
    id: "blob-decode-fallback",
    priority: 30,
    canHandle(source) {
      return source.kind === "blob";
    },
    async render(source, options) {
      if (source.kind !== "blob") {
        throw new Error("Invalid source kind for blob-decode-fallback strategy");
      }
      const maxDimension =
        options.maxDimension ?? DEFAULT_PREVIEW_MAX_DIMENSION;

      const isNative = await canBrowserDecodeBlobNatively(
        source.blob,
        source.fileNameHint,
      );
      if (isNative && isImagePreviewWorkerSupported()) {
        try {
          const workerResult = await createImagePreviewInWorker(
            source.blob,
            maxDimension,
          );
          return {
            objectUrl: URL.createObjectURL(workerResult.previewBlob),
            ownsObjectUrl: true,
            width: workerResult.previewWidth,
            height: workerResult.previewHeight,
            fidelity: workerResult.wasDownscaled ? "downscaled" : "converted",
            strategyId: "blob-worker-downscale",
          };
        } catch {
          // Fall through to full decode + ImageData pipeline below.
        }
      }

      const decoded = await decodeBlobToImageData(source.blob, {
        fileNameHint: source.fileNameHint,
      });
      const result = await pipeline.resolve(
        { kind: "image-data", imageData: decoded.imageData },
        options,
      );
      return {
        ...result,
        fidelity:
          result.fidelity === "downscaled" ? "downscaled" : "converted",
      };
    },
  };
}

export class PreviewPipeline {
  private strategies: PreviewStrategy[] = [];

  constructor(initialStrategies?: PreviewStrategy[]) {
    if (initialStrategies) {
      for (const strategy of initialStrategies) {
        this.register(strategy);
      }
    }
  }

  register(strategy: PreviewStrategy): void {
    this.strategies = this.strategies
      .filter((s) => s.id !== strategy.id)
      .concat(strategy)
      .sort((a, b) => b.priority - a.priority);
  }

  unregister(strategyId: string): void {
    this.strategies = this.strategies.filter((s) => s.id !== strategyId);
  }

  async resolve(
    source: PreviewSource,
    options: PreviewRenderOptions = {},
  ): Promise<PreviewRenderResult> {
    let lastError: unknown = null;

    for (const strategy of this.strategies) {
      if (options.signal?.aborted) {
        throw new Error("Preview resolution aborted");
      }

      let supported = false;
      try {
        supported = await strategy.canHandle(source, options);
      } catch {
        supported = false;
      }

      if (!supported) continue;

      try {
        return await strategy.render(source, options);
      } catch (error) {
        lastError = error;
      }
    }

    if (lastError instanceof Error) {
      throw lastError;
    }

    throw new Error("No preview strategy could render the provided source");
  }
}

export function createDefaultPreviewPipeline(): PreviewPipeline {
  const pipeline = new PreviewPipeline([
    directUrlStrategy,
    directBlobStrategy,
    imageDataWorkerStrategy,
    imageDataMainThreadStrategy,
  ]);
  pipeline.register(createBlobFallbackStrategy(pipeline));
  return pipeline;
}

const defaultPreviewPipeline = createDefaultPreviewPipeline();

export function registerPreviewStrategy(strategy: PreviewStrategy): void {
  defaultPreviewPipeline.register(strategy);
}

export function unregisterPreviewStrategy(strategyId: string): void {
  defaultPreviewPipeline.unregister(strategyId);
}

export function resolvePreview(
  source: PreviewSource,
  options: PreviewRenderOptions = {},
): Promise<PreviewRenderResult> {
  return defaultPreviewPipeline.resolve(source, options);
}
