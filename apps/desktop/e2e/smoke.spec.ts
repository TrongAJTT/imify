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
});
