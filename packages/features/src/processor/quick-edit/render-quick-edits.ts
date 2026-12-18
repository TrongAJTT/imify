import {
  getCroppedPixelRect,
  getOrientedDimensions,
  hasAnyQuickEdits,
  hasCropOrTransformEdits,
} from "./quick-edit-store";
import type {
  NormalizedPoint,
  QuickEditOperation,
  QuickEditSnapshot,
  QuickEditTransform,
} from "./types";

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type ScratchCanvas = OffscreenCanvas | HTMLCanvasElement;

function createScratchCanvas(width: number, height: number): ScratchCanvas {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(safeW, safeH);
  }
  const canvas = document.createElement("canvas");
  canvas.width = safeW;
  canvas.height = safeH;
  return canvas;
}

function get2DContext(canvas: ScratchCanvas): Canvas2D {
  const ctx = canvas.getContext("2d") as Canvas2D | null;
  if (!ctx) {
    throw new Error("Cannot acquire 2D context for Quick Edit rendering");
  }
  return ctx;
}

function releaseScratchCanvas(canvas: ScratchCanvas | null | undefined) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

async function canvasToPngBlob(canvas: ScratchCanvas): Promise<Blob> {
  if ("convertToBlob" in canvas && typeof canvas.convertToBlob === "function") {
    return await canvas.convertToBlob({ type: "image/png" });
  }
  return await new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode Quick Edit canvas"));
    }, "image/png");
  });
}

let cachedFilterSupport: boolean | null = null;
function supportsCanvasBlurFilter(): boolean {
  if (cachedFilterSupport !== null) return cachedFilterSupport;
  try {
    const test = createScratchCanvas(2, 2);
    const ctx = get2DContext(test);
    cachedFilterSupport = typeof (ctx as CanvasRenderingContext2D).filter === "string";
    releaseScratchCanvas(test);
  } catch {
    cachedFilterSupport = false;
  }
  return cachedFilterSupport;
}

export function drawOrientedImage(
  ctx: Canvas2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  transform: QuickEditTransform,
) {
  const { width: orientedW, height: orientedH } = getOrientedDimensions(
    sourceWidth,
    sourceHeight,
    transform.rotation,
  );
  ctx.save();
  ctx.translate(orientedW / 2, orientedH / 2);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
  ctx.drawImage(
    source,
    -sourceWidth / 2,
    -sourceHeight / 2,
    sourceWidth,
    sourceHeight,
  );
  ctx.restore();
}

function traceSmoothStroke(
  ctx: Canvas2D,
  points: NormalizedPoint[],
  width: number,
  height: number,
) {
  if (points.length === 0) return;
  const first = points[0]!;
  ctx.beginPath();
  ctx.moveTo(first.x * width, first.y * height);

  if (points.length === 1) {
    ctx.lineTo(first.x * width + 0.01, first.y * height + 0.01);
    return;
  }

  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = ((curr.x + next.x) / 2) * width;
    const midY = ((curr.y + next.y) / 2) * height;
    ctx.quadraticCurveTo(curr.x * width, curr.y * height, midX, midY);
  }

  const last = points[points.length - 1]!;
  ctx.lineTo(last.x * width, last.y * height);
}

function drawPaintOperation(
  ctx: Canvas2D,
  op: Exclude<QuickEditOperation, { kind: "redact" }>,
  width: number,
  height: number,
) {
  const minEdge = Math.max(1, Math.min(width, height));
  const strokeWidth = Math.max(1, op.sizeRatio * minEdge);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = strokeWidth;

  if (op.kind === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000000";
    ctx.globalAlpha = 1;
    traceSmoothStroke(ctx, op.points, width, height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = Math.max(0.05, Math.min(1, op.opacity / 100));
  ctx.strokeStyle = op.color;
  ctx.fillStyle = op.color;

  if (op.kind === "brush") {
    traceSmoothStroke(ctx, op.points, width, height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const x1 = op.start.x * width;
  const y1 = op.start.y * height;
  const x2 = op.end.x * width;
  const y2 = op.end.y * height;

  if (op.shape === "line" || op.shape === "arrow") {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (op.shape === "arrow") {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(strokeWidth * 3.2, 12);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        y2 - headLen * Math.sin(angle - Math.PI / 6),
      );
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        y2 - headLen * Math.sin(angle + Math.PI / 6),
      );
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const rx = Math.min(x1, x2);
  const ry = Math.min(y1, y2);
  const rw = Math.abs(x2 - x1);
  const rh = Math.abs(y2 - y1);

  if (op.shape === "rect") {
    if (op.fillMode === "fill") {
      ctx.fillRect(rx, ry, rw, rh);
    } else {
      ctx.strokeRect(rx, ry, rw, rh);
    }
  } else if (op.shape === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(
      rx + rw / 2,
      ry + rh / 2,
      Math.max(0.5, rw / 2),
      Math.max(0.5, rh / 2),
      0,
      0,
      Math.PI * 2,
    );
    if (op.fillMode === "fill") {
      ctx.fill();
    } else {
      ctx.stroke();
    }
  }

  ctx.restore();
}

function createMosaicSource(
  baseCanvas: ScratchCanvas,
  width: number,
  height: number,
  intensity: number,
): ScratchCanvas {
  const minEdge = Math.max(1, Math.min(width, height));
  const blockPx = Math.max(4, Math.round((intensity / 100) * (minEdge * 0.045) + 4));
  const smallW = Math.max(1, Math.round(width / blockPx));
  const smallH = Math.max(1, Math.round(height / blockPx));

  const tiny = createScratchCanvas(smallW, smallH);
  const tinyCtx = get2DContext(tiny);
  tinyCtx.imageSmoothingEnabled = true;
  tinyCtx.drawImage(baseCanvas, 0, 0, smallW, smallH);

  const out = createScratchCanvas(width, height);
  const outCtx = get2DContext(out);
  outCtx.imageSmoothingEnabled = false;
  outCtx.drawImage(tiny, 0, 0, width, height);
  releaseScratchCanvas(tiny);
  return out;
}

function createBlurSource(
  baseCanvas: ScratchCanvas,
  width: number,
  height: number,
  intensity: number,
): ScratchCanvas {
  const minEdge = Math.max(1, Math.min(width, height));
  const blurRadius = Math.max(2, Math.round((intensity / 100) * (minEdge * 0.035) + 2));

  const out = createScratchCanvas(width, height);
  const outCtx = get2DContext(out);

  if (supportsCanvasBlurFilter()) {
    outCtx.save();
    (outCtx as CanvasRenderingContext2D).filter = `blur(${blurRadius}px)`;
    // Draw slightly padded or clamped to avoid transparent edge bleed
    outCtx.drawImage(baseCanvas, 0, 0, width, height);
    outCtx.restore();
    return out;
  }

  // Fallback for environments where OffscreenCanvas ctx.filter is ignored (e.g., WebKitGTK)
  const scaleFactor = Math.max(3, Math.round(blurRadius * 0.65));
  const smallW = Math.max(1, Math.round(width / scaleFactor));
  const smallH = Math.max(1, Math.round(height / scaleFactor));
  const passA = createScratchCanvas(smallW, smallH);
  const passACtx = get2DContext(passA);
  passACtx.imageSmoothingEnabled = true;
  passACtx.drawImage(baseCanvas, 0, 0, smallW, smallH);

  outCtx.imageSmoothingEnabled = true;
  outCtx.drawImage(passA, 0, 0, width, height);
  releaseScratchCanvas(passA);
  return out;
}

function applyRedactOperation(
  targetCanvas: ScratchCanvas,
  op: Extract<QuickEditOperation, { kind: "redact" }>,
  width: number,
  height: number,
) {
  const targetCtx = get2DContext(targetCanvas);

  if (op.mode === "solid") {
    targetCtx.save();
    targetCtx.fillStyle = op.color || "#0f172a";
    targetCtx.strokeStyle = op.color || "#0f172a";
    targetCtx.lineCap = "round";
    targetCtx.lineJoin = "round";
    if (op.geometry === "rect" && op.rect) {
      targetCtx.fillRect(
        op.rect.x * width,
        op.rect.y * height,
        op.rect.width * width,
        op.rect.height * height,
      );
    } else if (op.geometry === "brush" && op.points?.length) {
      const minEdge = Math.max(1, Math.min(width, height));
      targetCtx.lineWidth = Math.max(2, op.sizeRatio * minEdge);
      traceSmoothStroke(targetCtx, op.points, width, height);
      targetCtx.stroke();
    }
    targetCtx.restore();
    return;
  }

  const filteredSource =
    op.mode === "mosaic"
      ? createMosaicSource(targetCanvas, width, height, op.intensity)
      : createBlurSource(targetCanvas, width, height, op.intensity);

  try {
    if (op.geometry === "rect" && op.rect) {
      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.rect(
        op.rect.x * width,
        op.rect.y * height,
        op.rect.width * width,
        op.rect.height * height,
      );
      targetCtx.clip();
      targetCtx.drawImage(filteredSource, 0, 0, width, height);
      targetCtx.restore();
    } else if (op.geometry === "brush" && op.points?.length) {
      const maskCanvas = createScratchCanvas(width, height);
      try {
        const maskCtx = get2DContext(maskCanvas);
        const minEdge = Math.max(1, Math.min(width, height));
        maskCtx.lineCap = "round";
        maskCtx.lineJoin = "round";
        maskCtx.strokeStyle = "#000000";
        maskCtx.lineWidth = Math.max(2, op.sizeRatio * minEdge);
        traceSmoothStroke(maskCtx, op.points, width, height);
        maskCtx.stroke();
        maskCtx.globalCompositeOperation = "source-in";
        maskCtx.drawImage(filteredSource, 0, 0, width, height);
        targetCtx.drawImage(maskCanvas, 0, 0, width, height);
      } finally {
        releaseScratchCanvas(maskCanvas);
      }
    }
  } finally {
    releaseScratchCanvas(filteredSource);
  }
}

/**
 * Renders the full oriented (uncropped) Quick Edit composite onto `targetCanvas`.
 * Used by both the live interactive canvas and export pipeline.
 */
export function renderOrientedComposite(
  targetCanvas: ScratchCanvas,
  orientedBase: CanvasImageSource,
  width: number,
  height: number,
  operations: QuickEditOperation[],
) {
  const ctx = get2DContext(targetCanvas);
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(orientedBase, 0, 0, width, height);

  const redactOps = operations.filter(
    (op): op is Extract<QuickEditOperation, { kind: "redact" }> =>
      op.kind === "redact",
  );
  for (const op of redactOps) {
    applyRedactOperation(targetCanvas, op, width, height);
  }

  const paintOps = operations.filter(
    (op): op is Exclude<QuickEditOperation, { kind: "redact" }> =>
      op.kind !== "redact",
  );
  if (paintOps.length > 0) {
    const paintLayer = createScratchCanvas(width, height);
    try {
      const paintCtx = get2DContext(paintLayer);
      for (const op of paintOps) {
        drawPaintOperation(paintCtx, op, width, height);
      }
      ctx.drawImage(paintLayer, 0, 0, width, height);
    } finally {
      releaseScratchCanvas(paintLayer);
    }
  }
}

export interface AppliedQuickEditsResult {
  editedBlob: Blob;
  croppedOriginalBlob: Blob | null;
  width: number;
  height: number;
}

export async function applyQuickEditsToImageBlob(
  sourceBlob: Blob,
  snapshot: QuickEditSnapshot,
  sourceDimensions?: { width: number; height: number } | null,
): Promise<AppliedQuickEditsResult> {
  if (!hasAnyQuickEdits(snapshot)) {
    return {
      editedBlob: sourceBlob,
      croppedOriginalBlob: null,
      width: sourceDimensions?.width ?? 0,
      height: sourceDimensions?.height ?? 0,
    };
  }

  const bitmap = await createImageBitmap(sourceBlob);
  let orientedCanvas: ScratchCanvas | null = null;
  let compositeCanvas: ScratchCanvas | null = null;
  let finalEditedCanvas: ScratchCanvas | null = null;
  let finalOriginalCanvas: ScratchCanvas | null = null;

  try {
    const { width: orientedW, height: orientedH } = getOrientedDimensions(
      bitmap.width,
      bitmap.height,
      snapshot.transform.rotation,
    );
    const cropPx = getCroppedPixelRect(orientedW, orientedH, snapshot.cropRect);

    orientedCanvas = createScratchCanvas(orientedW, orientedH);
    const orientedCtx = get2DContext(orientedCanvas);
    drawOrientedImage(
      orientedCtx,
      bitmap,
      bitmap.width,
      bitmap.height,
      snapshot.transform,
    );

    compositeCanvas = createScratchCanvas(orientedW, orientedH);
    renderOrientedComposite(
      compositeCanvas,
      orientedCanvas,
      orientedW,
      orientedH,
      snapshot.operations,
    );

    finalEditedCanvas = createScratchCanvas(cropPx.width, cropPx.height);
    const finalEditedCtx = get2DContext(finalEditedCanvas);
    finalEditedCtx.drawImage(
      compositeCanvas,
      cropPx.x,
      cropPx.y,
      cropPx.width,
      cropPx.height,
      0,
      0,
      cropPx.width,
      cropPx.height,
    );
    const editedBlob = await canvasToPngBlob(finalEditedCanvas);

    let croppedOriginalBlob: Blob | null = null;
    if (hasCropOrTransformEdits(snapshot)) {
      finalOriginalCanvas = createScratchCanvas(cropPx.width, cropPx.height);
      const finalOrigCtx = get2DContext(finalOriginalCanvas);
      finalOrigCtx.drawImage(
        orientedCanvas,
        cropPx.x,
        cropPx.y,
        cropPx.width,
        cropPx.height,
        0,
        0,
        cropPx.width,
        cropPx.height,
      );
      croppedOriginalBlob = await canvasToPngBlob(finalOriginalCanvas);
    }

    return {
      editedBlob,
      croppedOriginalBlob,
      width: cropPx.width,
      height: cropPx.height,
    };
  } finally {
    bitmap.close();
    releaseScratchCanvas(orientedCanvas);
    releaseScratchCanvas(compositeCanvas);
    releaseScratchCanvas(finalEditedCanvas);
    releaseScratchCanvas(finalOriginalCanvas);
  }
}
