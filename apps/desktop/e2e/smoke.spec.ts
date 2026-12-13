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

    await closeBtn.click();
    await expect(settingsDialog).toBeHidden();

    expect(pageErrors).toEqual([]);
  });
});
