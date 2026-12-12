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
