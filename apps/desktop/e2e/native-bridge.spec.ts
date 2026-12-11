import { expect, test } from "@playwright/test";
import { installWailsMock } from "./helpers/wails-mock";

test.describe("Wails v3 Native Bridge", () => {
  test("routes QR Generator SVG export through BridgeService.SaveFileBase64", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    const nav = page.locator("nav").filter({
      has: page.getByRole("button", {
        name: /Collapse navigation|Expand navigation/,
      }),
    });

    await nav.locator("button", { hasText: /QR Generator/i }).click();

    const qrInput = page
      .locator(
        "main textarea, main input:not([type='file']):not([type='checkbox']):not([type='radio'])",
      )
      .first();
    await qrInput.waitFor({ state: "visible" });
    await qrInput.fill("https://imify.app");

    const svgButton = page.locator("main button", { hasText: /^SVG$/ }).first();
    await expect(svgButton).toBeEnabled();
    await svgButton.click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    const call = recorder.saveCalls[0];
    expect(call.filename).toMatch(/^imify-qr-.*\.svg$/);
    const decoded = Buffer.from(call.dataBase64, "base64").toString("utf8");
    expect(decoded).toContain("<svg");
  });

  test("routes QR Generator PNG binary export through BridgeService.SaveFileBase64", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    const nav = page.locator("nav").filter({
      has: page.getByRole("button", {
        name: /Collapse navigation|Expand navigation/,
      }),
    });

    await nav.locator("button", { hasText: /QR Generator/i }).click();

    const qrInput = page
      .locator(
        "main textarea, main input:not([type='file']):not([type='checkbox']):not([type='radio'])",
      )
      .first();
    await qrInput.waitFor({ state: "visible" });
    await qrInput.fill("https://imify.app");

    const pngButton = page.locator("main button", { hasText: /^PNG$/ }).first();
    await expect(pngButton).toBeEnabled();
    await pngButton.click();

    await expect
      .poll(() => recorder.saveCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    const call = recorder.saveCalls[0];
    expect(call.filename).toMatch(/^imify-qr-.*\.png$/);
    const bytes = Buffer.from(call.dataBase64, "base64");
    // PNG magic signature: 89 50 4E 47
    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  });
});
