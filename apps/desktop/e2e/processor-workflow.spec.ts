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
});
