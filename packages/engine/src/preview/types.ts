export type PreviewSource =
  | {
      kind: "blob";
      blob: Blob;
      fileNameHint?: string;
      width?: number;
      height?: number;
    }
  | {
      kind: "image-data";
      imageData: ImageData;
    }
  | {
      kind: "url";
      url: string;
      width?: number;
      height?: number;
    };

export type PreviewFidelity = "exact" | "downscaled" | "converted" | "degraded";

export interface PreviewRenderOptions {
  maxDimension?: number;
  signal?: AbortSignal;
}

export interface PreviewRenderResult {
  objectUrl: string;
  /** True only when this pipeline created the blob URL and the caller owns revocation. */
  ownsObjectUrl: boolean;
  width: number;
  height: number;
  fidelity: PreviewFidelity;
  strategyId: string;
}

export interface PreviewStrategy {
  readonly id: string;
  readonly priority: number;
  canHandle(
    source: PreviewSource,
    options: PreviewRenderOptions,
  ): Promise<boolean> | boolean;
  render(
    source: PreviewSource,
    options: PreviewRenderOptions,
  ): Promise<PreviewRenderResult>;
}
