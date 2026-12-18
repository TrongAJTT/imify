import { expect, test } from "@playwright/test";
import { installWailsMock } from "./helpers/wails-mock";

test.describe("Wails v3 Native Bridge", () => {
  test("routes QR Generator SVG export through BridgeService.SaveFileBase64", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    await page
      .locator("nav button")
      .filter({ hasText: /Single Processor/i })
      .first()
      .click();
    await expect(page.locator("aside select").first()).toBeVisible({
      timeout: 10_000,
    });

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

    await page
      .locator("nav button")
      .filter({ hasText: /Single Processor/i })
      .first()
      .click();
    await expect(page.locator("aside select").first()).toBeVisible({
      timeout: 10_000,
    });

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

  test("routes Wails OS file drop event into Single Processor dropzone", async ({
    page,
  }) => {
    const recorder = await installWailsMock(page);
    await page.goto("/");

    await page
      .locator("nav button")
      .filter({ hasText: /Single Processor/i })
      .first()
      .click();
    await expect(page.locator("aside select").first()).toBeVisible({
      timeout: 10_000,
    });

    const pngBase64 = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 160;
      c.height = 90;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0ea5e9";
        ctx.fillRect(0, 0, 160, 90);
      }
      return c.toDataURL("image/png").split(",")[1] || "";
    });

    recorder.mockFiles["/tmp/dropped-sample.png"] = {
      name: "dropped-sample.png",
      mimeType: "image/png",
      dataBase64: pngBase64,
    };

    const dropTarget = page.locator("[data-file-drop-target]").last();
    await expect(dropTarget).toBeVisible();
    const box = await dropTarget.boundingBox();
    expect(box).not.toBeNull();

    await page.evaluate(
      ({ x, y }) => {
        const wails = (
          window as unknown as {
            _wails?: { dispatchWailsEvent?: (event: unknown) => void };
          }
        )._wails;
        wails?.dispatchWailsEvent?.({
          name: "imify:files-dropped",
          data: {
            files: ["/tmp/dropped-sample.png"],
            x,
            y,
          },
        });
      },
      {
        x: box!.x + box!.width / 2,
        y: box!.y + box!.height / 2,
      },
    );

    await expect
      .poll(() => recorder.readFilesCalls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);
    await expect(page.getByText("dropped-sample.png")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("160 x 90").first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
