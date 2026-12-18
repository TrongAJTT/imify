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

async function openSingleProcessor(page: import("@playwright/test").Page) {
  await page
    .locator("nav button")
    .filter({ hasText: /Single Processor/i })
    .first()
    .click();
  await expect(page.locator("aside select").first()).toBeVisible({
    timeout: 10_000,
  });
}

test.describe("Single Processor WASM + Native Save Workflow", () => {
  test("loads a PNG image, processes it, and saves via BridgeService.SaveFileBase64", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");
    await openSingleProcessor(page);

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

  test("encodes WebP via libwebp WASM SIMD worker when Effort > 5", async ({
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
    await openSingleProcessor(page);

    // Create a 256x256 textured gradient PNG
    const pngBase64 = await page.evaluate(async () => {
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
      return c.toDataURL("image/png").split(",")[1] || "";
    });

    // Switch target format to WebP and pick Effort 6 (triggers libwebp WASM SIMD worker)
    const targetFormatSelect = page.locator("aside select").first();
    await targetFormatSelect.selectOption("webp");

    const effortSelect = page.locator("aside select").nth(1);
    await effortSelect.selectOption("6");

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
  });

  test("flex-fills remaining center-panel height without manual ns-resize handle", async ({
    page,
  }) => {
    await installWailsMock(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await openSingleProcessor(page);

    const pngBuffer = createMinimalPng(24, 32);
    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "portrait.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });

    const measureCanvasFill = async () =>
      page.evaluate(() => {
        const main = document.querySelector("main");
        const canvasShell = main?.querySelector('[class*="[--ck-a:"]');
        if (!main || !canvasShell) return null;
        const mainRect = main.getBoundingClientRect();
        const canvasRect = canvasShell.getBoundingClientRect();
        const paddingBottom = parseFloat(
          getComputedStyle(main).paddingBottom || "0",
        );
        return {
          canvasHeight: canvasRect.height,
          bottomGap: mainRect.bottom - paddingBottom - canvasRect.bottom,
          mainScrollOverflow: main.scrollHeight - main.clientHeight,
          nsResizeHandles: main.querySelectorAll('[style*="ns-resize"]').length,
        };
      });

    const initialMetrics = await measureCanvasFill();
    expect(initialMetrics).not.toBeNull();
    expect(initialMetrics!.nsResizeHandles).toBe(0);
    expect(initialMetrics!.mainScrollOverflow).toBeLessThanOrEqual(2);
    expect(Math.abs(initialMetrics!.bottomGap)).toBeLessThanOrEqual(4);

    // Resize viewport taller and confirm canvas expands automatically
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect
      .poll(async () => (await measureCanvasFill())?.canvasHeight ?? 0)
      .toBeGreaterThan(initialMetrics!.canvasHeight + 150);

    const grownMetrics = await measureCanvasFill();
    expect(grownMetrics!.mainScrollOverflow).toBeLessThanOrEqual(2);
    expect(Math.abs(grownMetrics!.bottomGap)).toBeLessThanOrEqual(4);
  });

  test("renders direct-blob comparison previews without false-positive fallback warning", async ({
    page,
  }) => {
    await installWailsMock(page);
    await page.goto("/");
    await openSingleProcessor(page);

    const targetFormatSelect = page.locator("aside select").first();
    await targetFormatSelect.selectOption("webp");

    const pngBuffer = createMinimalPng(32, 32);
    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "faithful-preview.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });

    const previewStats = await page.evaluate(() => {
      const main = document.querySelector("main");
      const imgs = Array.from(main?.querySelectorAll("img") ?? []);
      const loadedImgs = imgs.filter(
        (img) => img.complete && img.naturalWidth > 0 && img.src.startsWith("blob:"),
      );
      const roseWarnings = main?.querySelectorAll(".text-rose-500").length ?? 0;
      return { loadedCount: loadedImgs.length, roseWarnings };
    });

    expect(previewStats.loadedCount).toBeGreaterThanOrEqual(2);
    expect(previewStats.roseWarnings).toBe(0);
  });

  test("Image Inspector detects Display P3 signal and supports 1px arrow stepping in Lightbox", async ({
    page,
  }) => {
    await page.goto("/");

    const inspectorNav = page
      .locator("nav button")
      .filter({ hasText: /Image Inspector|Kiểm tra ảnh/i })
      .first();
    await inspectorNav.click();
    await expect(page.locator("main")).toContainText(
      /Supports JPG, PNG, WebP, AVIF|Hỗ trợ JPG, PNG, WebP, AVIF/i,
    );

    const basePng = createMinimalPng(20, 20);
    // Insert cICP chunk (Display P3 primaries = 12) right before IEND
    const iendOffset = basePng.length - 12;
    const cicpChunk = makeChunk("cICP", Buffer.from([12, 13, 0, 1]));
    const p3Png = Buffer.concat([
      basePng.subarray(0, iendOffset),
      cicpChunk,
      basePng.subarray(iendOffset),
    ]);

    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "display-p3-sample.png",
      mimeType: "image/png",
      buffer: p3Png,
    });

    await expect(page.locator("main")).toContainText("Display P3", {
      timeout: 15_000,
    });

    const inspectBtn = page
      .locator("main button", { hasText: /Inspect Pixels|Soi Pixel/i })
      .first();
    await inspectBtn.click();

    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    const coords = page.getByTestId("lightbox-pixel-coords");
    await expect(coords).toHaveText("(10, 10)");

    await page.keyboard.press("ArrowRight");
    await expect(coords).toHaveText("(11, 10)");

    await page.keyboard.press("ArrowDown");
    await expect(coords).toHaveText("(11, 11)");

    await page.keyboard.press("ArrowLeft");
    await expect(coords).toHaveText("(10, 11)");

    await page.keyboard.press("ArrowUp");
    await expect(coords).toHaveText("(10, 10)");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Home Dashboard Quick Drop hands off image directly to Image Inspector", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("main")).toContainText(/Quick Drop|Mở nhanh ảnh/i);

    const inspectToggle = page
      .locator("main button", { hasText: /^Inspect$|^Kiểm tra ảnh$/i })
      .first();
    await inspectToggle.click();

    const pngBuffer = createMinimalPng(18, 22);
    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "dashboard-handoff.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    await expect(page.locator("main")).toContainText("dashboard-handoff.png", {
      timeout: 15_000,
    });
    await expect(page.locator("main")).toContainText("18 × 22 px");
  });

  test("Batch Processor converts multiple files in Worker Pool and exports ZIP via PackagerWorker", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    await page
      .locator("nav button")
      .filter({ hasText: /Batch Processor/i })
      .first()
      .click();
    await expect(page.locator("aside select").first()).toBeVisible({
      timeout: 10_000,
    });

    const targetFormatSelect = page.locator("aside select").first();
    await targetFormatSelect.selectOption("webp");
    const effortSelect = page.locator("aside select").nth(1);
    await effortSelect.selectOption("6");

    const pngA = createMinimalPng(20, 20);
    const pngB = createMinimalPng(24, 16);
    const fileInput = page.locator('main input[type="file"]').first();
    await fileInput.setInputFiles([
      { name: "alpha.png", mimeType: "image/png", buffer: pngA },
      { name: "beta.png", mimeType: "image/png", buffer: pngB },
    ]);

    const startBtn = page
      .locator("main button", { hasText: /Start Batch|Bắt đầu xử lý/i })
      .first();
    await expect(startBtn).toBeEnabled({ timeout: 10_000 });
    await startBtn.click();

    await expect(page.locator("main")).toContainText(
      /Batch Completed|Hoàn thành xử lý hàng loạt/i,
      { timeout: 15_000 },
    );

    const downloadZipBtn = page
      .locator("main button", { hasText: /Download ZIP|Tải tệp ZIP/i })
      .first();
    await expect(downloadZipBtn).toBeEnabled();
    await downloadZipBtn.click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    const savedZip = recorder.saveCalls[0];
    expect(savedZip.filename).toMatch(/^imify_batch_.*\.zip$/);
    const zipBytes = Buffer.from(savedZip.dataBase64, "base64");
    expect(zipBytes.subarray(0, 2).toString("ascii")).toBe("PK");
  });

  test("RenameInputDialog supports live preview, Cancel/Esc abort, and confirms [Input] filenames", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");
    await openSingleProcessor(page);

    // Open File Renaming dialog from sidebar and append [Input] tag
    const fileRenamingRow = page
      .locator("aside button", { hasText: /File Renaming|Đổi tên tệp/i })
      .first();
    await fileRenamingRow.click();

    const patternDialog = page.locator("dialog[open]").last();
    await expect(patternDialog).toBeVisible({ timeout: 5_000 });
    await patternDialog.locator("button", { hasText: "[Input]" }).first().click();
    await patternDialog
      .locator("button", { hasText: /Apply pattern|Áp dụng cấu trúc/i })
      .first()
      .click();
    await expect(patternDialog).toBeHidden();

    // Attach image and trigger Download -> opens RenameInputDialog
    const pngBuffer = createMinimalPng(16, 16);
    await page.locator('main input[type="file"]').first().setInputFiles({
      name: "banner.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });
    await downloadBtn.click();

    const renameModal = page.locator("dialog[open]").last();
    await expect(renameModal).toBeVisible({ timeout: 5_000 });

    const textInput = renameModal.locator("input").first();
    await textInput.fill("campaign_2026");
    await expect(renameModal).toContainText("campaign_2026");

    // Cancel button aborts cleanly without saving
    await renameModal
      .locator("button", { hasText: /^Cancel$|^Hủy$/i })
      .first()
      .click();
    await expect(renameModal).toBeHidden();
    expect(recorder.saveCalls.length).toBe(0);

    // Escape key also aborts cleanly without saving
    await downloadBtn.click();
    await expect(renameModal).toBeVisible({ timeout: 5_000 });
    await page.keyboard.press("Escape");
    await expect(renameModal).toBeHidden();
    expect(recorder.saveCalls.length).toBe(0);

    // Confirming saves file with custom input embedded
    await downloadBtn.click();
    await expect(renameModal).toBeVisible({ timeout: 5_000 });
    await renameModal.locator("input").first().fill("holiday");
    await renameModal
      .locator("button", { hasText: /Download|Tải xuống|Confirm|Xác nhận/i })
      .first()
      .click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBe(1);
    expect(recorder.saveCalls[0].filename).toContain("holiday");
  });

  test("loads squoosh_resize WASM cleanly without Vite ?import 500 error when Lanczos3 is selected", async ({
    page,
  }) => {
    const wasmJsStatuses = new Map<string, number>();
    const badWasmResponses: Array<{ url: string; status: number }> = [];
    const invalidImportUrls: string[] = [];

    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/assets/wasm/") && url.includes("?import")) {
        invalidImportUrls.push(url);
      }
    });

    page.on("response", (res) => {
      const url = res.url();
      if (url.includes("/assets/wasm/")) {
        wasmJsStatuses.set(url, res.status());
        if (res.status() >= 400) {
          badWasmResponses.push({ url, status: res.status() });
        }
      }
    });

    await installWailsMock(page);
    await page.goto("/");
    await openSingleProcessor(page);

    await page
      .locator("aside button", { hasText: /Resize|Thay đổi kích thước/i })
      .first()
      .click();

    await page
      .getByRole("button", { name: "Open quick resize presets", exact: true })
      .click();
    await page.getByRole("button", { name: "50%", exact: true }).click();

    const resamplingSelect = page.locator(
      'aside select:has(option[value="lanczos3"])',
    );
    await expect(resamplingSelect).toBeVisible({ timeout: 5_000 });
    await resamplingSelect.selectOption("lanczos3");

    const pngBuffer = createMinimalPng(64, 64);
    await page.locator('main input[type="file"]').first().setInputFiles({
      name: "lanczos-test.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const downloadBtn = page
      .locator("main button", { hasText: /Download|Tải xuống/i })
      .first();
    await expect(downloadBtn).toBeEnabled({ timeout: 15_000 });

    await expect
      .poll(
        () =>
          Array.from(wasmJsStatuses.keys()).some((u) =>
            u.endsWith("/assets/wasm/squoosh_resize.js"),
          ) &&
          Array.from(wasmJsStatuses.keys()).some((u) =>
            u.endsWith("/assets/wasm/squoosh_resize_bg.wasm"),
          ),
        { timeout: 10_000 },
      )
      .toBe(true);

    expect(invalidImportUrls).toEqual([]);
    expect(badWasmResponses).toEqual([]);
  });
});
