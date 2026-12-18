import { expect, test } from "@playwright/test";
import zlib from "node:zlib";
import { installWailsMock } from "./helpers/wails-mock";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createMinimalPng(width = 16, height = 16): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const idx = y * stride + 1 + x * 4;
      raw[idx] = 56;
      raw[idx + 1] = 189;
      raw[idx + 2] = 248;
      raw[idx + 3] = 255;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

test.describe("Single Processor WASM + Native Save Workflow", () => {
  test("loads a PNG image, processes it, and saves via BridgeService.SaveFileBase64", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    const pngBuffer = createMinimalPng(16, 16);
    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });
    await downloadBtn.click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    const saved = recorder.saveCalls[0];
    expect(saved.filename).toMatch(/^sample\./);
    expect(Buffer.from(saved.dataBase64, "base64").length).toBeGreaterThan(0);
  });

  test("encodes default WebP via libwebp WASM SIMD worker instead of canvas.toBlob", async ({
    page,
  }) => {
    const wasmRequests: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes(".wasm")) {
        wasmRequests.push(req.url());
      }
    });

    const recorder = await installWailsMock(page);
    await page.goto("/");

    // Create a 256x256 textured gradient PNG + measure raw canvas.toBlob WebP size at 88%
    const { pngBase64, canvasWebpSize } = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext("2d")!;
      const imgData = ctx.createImageData(256, 256);
      for (let y = 0; y < 256; y += 1) {
        for (let x = 0; x < 256; x += 1) {
          const i = (y * 256 + x) * 4;
          const ripple = Math.floor(Math.sin(x * 0.21) * Math.cos(y * 0.17) * 40 + 40);
          imgData.data[i] = (x + ripple) & 255;
          imgData.data[i + 1] = (y + ripple * 2) & 255;
          imgData.data[i + 2] = ((x ^ y) + ripple) & 255;
          imgData.data[i + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);

      const canvasBlob = await new Promise<Blob>((resolve) => {
        c.toBlob((blob) => resolve(blob!), "image/webp", 0.88);
      });
      const pngDataUrl = c.toDataURL("image/png");
      return {
        pngBase64: pngDataUrl.split(",")[1] || "",
        canvasWebpSize: canvasBlob.size,
      };
    });

    // Switch target format to WebP in sidebar before uploading
    const targetFormatSelect = page.locator("aside select").first();
    await targetFormatSelect.selectOption("webp");

    // Set Quality to 88
    const qualitySlider = page.locator('aside input[type="range"]').first();
    await qualitySlider.fill("88");
    await qualitySlider.dispatchEvent("change");

    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "textured-photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(pngBase64, "base64"),
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });
    await downloadBtn.click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    const saved = recorder.saveCalls[0];
    expect(saved.filename).toMatch(/^textured-photo.*\.webp$/);
    const outBuf = Buffer.from(saved.dataBase64, "base64");
    expect(outBuf.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(outBuf.subarray(8, 12).toString("ascii")).toBe("WEBP");
    expect(
      wasmRequests.some((url) => url.includes("webp_enc_simd.wasm")),
    ).toBe(true);
    expect(outBuf.length).toBeLessThanOrEqual(canvasWebpSize);
  });
});
