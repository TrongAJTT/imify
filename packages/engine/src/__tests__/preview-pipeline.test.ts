import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PreviewPipeline,
  createDefaultPreviewPipeline,
  resetPreviewCapabilityCache,
  resolveBlobMimeType,
  shouldDownscaleForRuntime,
} from "../preview";

describe("Adaptive Preview Pipeline", () => {
  afterEach(() => {
    resetPreviewCapabilityCache();
    vi.restoreAllMocks();
  });

  it("resolves MIME types from blob type or fileNameHint", () => {
    expect(
      resolveBlobMimeType(new Blob(["x"], { type: "image/webp" }), "a.jpg"),
    ).toBe("image/webp");
    expect(resolveBlobMimeType(new Blob(["x"]), "photo.TIFF")).toBe(
      "image/tiff",
    );
    expect(resolveBlobMimeType(new Blob(["x"]), "photo.jxl")).toBe("image/jxl");
  });

  it("routes native blobs directly via DirectBlobStrategy with exact fidelity", async () => {
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-direct-url");

    const pipeline = createDefaultPreviewPipeline();
    const result = await pipeline.resolve({
      kind: "blob",
      blob: new Blob(["abc"], { type: "image/jpeg" }),
      fileNameHint: "sample.jpg",
      width: 1200,
      height: 800,
    });

    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(result.objectUrl).toBe("blob:mock-direct-url");
    expect(result.ownsObjectUrl).toBe(true);
    expect(result.fidelity).toBe("exact");
    expect(result.strategyId).toBe("direct-blob");
  });

  it("routes direct URLs without claiming ownership", async () => {
    const pipeline = createDefaultPreviewPipeline();
    const result = await pipeline.resolve({
      kind: "url",
      url: "blob:external-url",
      width: 640,
      height: 480,
    });

    expect(result.objectUrl).toBe("blob:external-url");
    expect(result.ownsObjectUrl).toBe(false);
    expect(result.fidelity).toBe("exact");
    expect(result.strategyId).toBe("direct-url");
  });

  it("allows registering higher-priority custom strategies (e.g. native decoder)", async () => {
    const pipeline = new PreviewPipeline();
    pipeline.register({
      id: "low",
      priority: 10,
      canHandle: () => true,
      render: async () => ({
        objectUrl: "blob:low",
        ownsObjectUrl: true,
        width: 10,
        height: 10,
        fidelity: "converted",
        strategyId: "low",
      }),
    });
    pipeline.register({
      id: "native-jxl",
      priority: 120,
      canHandle: (s) =>
        s.kind === "blob" && s.fileNameHint?.endsWith(".jxl") === true,
      render: async () => ({
        objectUrl: "blob:native-jxl",
        ownsObjectUrl: true,
        width: 100,
        height: 100,
        fidelity: "exact",
        strategyId: "native-jxl",
      }),
    });

    const result = await pipeline.resolve({
      kind: "blob",
      blob: new Blob(["jxl"], { type: "image/jxl" }),
      fileNameHint: "test.jxl",
    });

    expect(result.strategyId).toBe("native-jxl");
    expect(result.objectUrl).toBe("blob:native-jxl");
    expect(result.fidelity).toBe("exact");
  });

  it("detects downscaling necessity against maxDimension", () => {
    expect(shouldDownscaleForRuntime(3000, 4000, 3072)).toBe(true);
    expect(shouldDownscaleForRuntime(1920, 1080, 3072)).toBe(false);
    expect(shouldDownscaleForRuntime(1920, 1080, undefined)).toBe(false);
  });
});
