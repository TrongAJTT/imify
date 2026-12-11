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
      const textLen = (await main.innerText()).trim().length;
      expect(textLen).toBeGreaterThan(0);
    }

    // Sidebar collapse / expand
    await page.getByRole("button", { name: "Collapse navigation" }).click();
    await expect(
      page.getByRole("button", { name: "Expand navigation" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Expand navigation" }).click();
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

    expect(pageErrors).toEqual([]);
  });
});
