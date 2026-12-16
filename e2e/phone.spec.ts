import { expect, test } from "./fixture";

test("on a phone the industry list opens from the menu button", async ({ page }) => {
  await page.goto("./");
  const rail = page.getByRole("navigation", { name: "Industries and groups" });
  await expect(rail).not.toBeInViewport();
  await page.getByRole("button", { name: "Show industries" }).click();
  await expect(rail).toBeInViewport();
  await rail.getByRole("link", { name: /Healthcare/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Healthcare");
  await expect(rail).not.toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
});

test("on a phone the year menu fits the screen", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("group", { name: "Years" })).toHaveCount(0);
  await page.getByRole("button", { name: "All years", exact: true }).click();
  const panel = (await page.locator(".years-panel").boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(width);
  expect(panel.y + panel.height).toBeLessThanOrEqual(height);
  await page.getByRole("group", { name: "Years" }).getByRole("button", { name: "10 years" }).click();
  await expect(page).toHaveURL(/years=2017-/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});
