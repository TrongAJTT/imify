import { expect, test } from "@playwright/test";

test.describe("Desktop Shell Smoke", () => {
  test("renders without runtime errors across all 14 tool tabs, dark mode, and sidebar collapse", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.stack || err.message);
    });

    await page.goto("/");
    await page.waitForTimeout(500);
    expect(pageErrors, `pageErrors: ${pageErrors.join("\n")}`).toEqual([]);

    const nav = page
      .locator("nav")
      .filter({
        has: page.getByRole("button", {
          name: /Collapse navigation|Expand navigation/,
        }),
      });
    const main = page.locator("main");

    await expect(nav).toBeVisible();
    await expect(main).toBeVisible();

    // All tool buttons inside left navigation (excluding collapse toggle button)
    const toolButtons = nav.locator(
      'button:not([aria-label="Collapse navigation"]):not([aria-label="Expand navigation"])',
    );
    const toolCount = await toolButtons.count();
    expect(toolCount).toBe(14);

    for (let i = 0; i < toolCount; i++) {
      const btn = toolButtons.nth(i);
      await btn.click();
      await expect(main).toBeVisible();
      await expect
        .poll(async () => (await main.innerText()).trim().length)
        .toBeGreaterThan(0);
    }

    // Sidebar collapse / expand & hover-to-expand overlay
    await page.getByRole("button", { name: "Collapse navigation" }).click();
    const expandBtn = page.getByRole("button", { name: "Expand navigation" });
    await expect(expandBtn).toBeVisible();
    await nav.hover();
    await expect(nav.getByText("Single Processor")).toBeVisible();
    await main.hover();
    await expect(nav.getByText("Single Processor")).toBeHidden();
    await expandBtn.click();
    await expect(
      page.getByRole("button", { name: "Collapse navigation" }),
    ).toBeVisible();

    // Dark mode toggle via header
    const wasDark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    const darkToggle = page
      .locator("header button")
      .filter({ has: page.locator("svg") })
      .nth(1);
    await darkToggle.click();
    const isDarkNow = await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    expect(isDarkNow).toBe(!wasDark);

    // Settings modal: square shell, no initial close-button focus ring, ToggleSwitch works
    await page
      .locator("header button")
      .filter({ has: page.locator("svg") })
      .last()
      .click();
    const settingsDialog = page.locator("dialog[open]");
    await expect(settingsDialog).toBeVisible();
    const dialogRadius = await settingsDialog.evaluate(
      (el) => getComputedStyle(el).borderRadius,
    );
    expect(dialogRadius).toBe("0px");

    const closeBtn = settingsDialog.getByRole("button", {
      name: "Close dialog",
    });
    await expect(closeBtn).not.toBeFocused();

    const expandHoverSwitch = settingsDialog
      .locator("label", { hasText: "Expand navigation on hover" })
      .getByRole("switch");
    await expect(expandHoverSwitch).toHaveAttribute("aria-checked", "true");
    await expandHoverSwitch.click();
    await expect(expandHoverSwitch).toHaveAttribute("aria-checked", "false");
    await expandHoverSwitch.click();
    await expect(expandHoverSwitch).toHaveAttribute("aria-checked", "true");

    // DiscreteSlider: dragging out of dialog bounds should update value without closing dialog
    const firstSlider = settingsDialog.locator('input[type="range"]').first();
    const sliderBox = await firstSlider.boundingBox();
    expect(sliderBox).not.toBeNull();
    if (sliderBox) {
      await page.mouse.move(
        sliderBox.x + sliderBox.width * 0.2,
        sliderBox.y + sliderBox.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(10, sliderBox.y + sliderBox.height / 2, { steps: 3 });
      await page.mouse.up();
    }
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.getByRole("button", { name: "Default" }).first().click();

    // Shortkeys tab: compact search with inline clear button
    await settingsDialog.getByRole("button", { name: "Shortkeys" }).click();
    const searchInput = settingsDialog.getByRole("textbox", {
      name: "Search shortcuts",
    });
    await searchInput.fill("Zoom");
    await expect(settingsDialog.getByText("Switch to Zoom mode")).toBeVisible();
    await settingsDialog.getByRole("button", { name: "Clear Search" }).click();
    await expect(searchInput).toHaveValue("");

    // Data Management tab: unified Asset Statistics card & Clear All Data row
    await settingsDialog
      .getByRole("button", { name: "Data Management" })
      .click();
    const assetStatsCard = settingsDialog.getByTestId("asset-stats-card");
    await expect(assetStatsCard).toBeVisible();
    await expect(assetStatsCard.getByText("ASSET STORAGE")).toBeVisible();
    await expect(assetStatsCard.getByText("FONT STORAGE")).toBeVisible();
    await expect(
      settingsDialog.getByRole("button", { name: "Clear All Data" }),
    ).toBeVisible();

    await closeBtn.click();
    await expect(settingsDialog).toBeHidden();

    expect(pageErrors).toEqual([]);
  });

  test("Single Processor Quick Edit Studio: Quick Resize, Crop, Paint, Blur", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.stack || err.message);
    });

    await page.goto("/");
    await page.waitForTimeout(400);

    // Ensure Single Processor is active and upload a 200x100 PNG via file input
    const pngBase64 = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 200;
      c.height = 100;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0ea5e9";
        ctx.fillRect(0, 0, 200, 100);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(40, 20, 80, 60);
      }
      return c.toDataURL("image/png").split(",")[1] || "";
    });

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "sample-quick-edit.png",
      mimeType: "image/png",
      buffer: Buffer.from(pngBase64, "base64"),
    });

    await expect(page.getByText("sample-quick-edit.png")).toBeVisible();
    await expect(page.getByText("200 x 100").first()).toBeVisible();

    // Quick Resize 50% in Quick Edit sidebar tab
    await page.getByRole("tab", { name: "Quick Edit" }).click();
    await page.getByRole("button", { name: "50%" }).click();
    await expect(page.getByText("100 x 50").first()).toBeVisible({
      timeout: 5000,
    });
    await page.getByRole("button", { name: "100%" }).click();

    // Crop mode: select 1:1 aspect ratio -> cropped dimensions become 100 x 100
    await page.getByRole("tab", { name: "Crop" }).click();
    await expect(page.getByTestId("quick-edit-crop-box")).toBeVisible();
    await page.getByRole("button", { name: "1:1" }).click();
    await expect(page.getByText("100 × 100 px")).toBeVisible();

    // Paint mode: draw a stroke on canvas
    await page.getByRole("tab", { name: "Paint" }).click();
    const editCanvas = page.locator("canvas").first();
    const box = await editCanvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.65, {
        steps: 4,
      });
      await page.mouse.up();
    }

    // Blur mode: drag a Mosaic box
    await page.getByRole("tab", { name: "Blur" }).click();
    await page.getByRole("tab", { name: "Mosaic" }).click();
    const blurBox = await editCanvas.boundingBox();
    if (blurBox) {
      await page.mouse.move(
        blurBox.x + blurBox.width * 0.3,
        blurBox.y + blurBox.height * 0.3,
      );
      await page.mouse.down();
      await page.mouse.move(
        blurBox.x + blurBox.width * 0.55,
        blurBox.y + blurBox.height * 0.55,
        { steps: 3 },
      );
      await page.mouse.up();
    }

    // Undo and Redo buttons should be enabled
    const undoBtn = page.getByRole("button", { name: "Undo" });
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();
    const redoBtn = page.getByRole("button", { name: "Redo" });
    await expect(redoBtn).toBeEnabled();
    await redoBtn.click();

    // Click Done -> returns to Slider compare mode and produces 100 x 100 result
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("100 x 100").first()).toBeVisible({
      timeout: 5000,
    });

    expect(pageErrors).toEqual([]);
  });
});
