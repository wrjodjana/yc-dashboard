import { readFileSync } from "node:fs";
import { expect, test } from "./fixture";

test("the overview shows groups by batch and opens a group", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "What YC companies are building" })).toBeVisible();
  await expect(page.locator(".kpi").first()).toContainText("55");
  const row = page.locator(".heatmap tr", { has: page.getByRole("link", { name: "Medical billing, claims & prior auth" }) });
  await expect(row.locator(".hm-total")).toHaveText("12");
  await row.getByRole("link", { name: "Medical billing, claims & prior auth", exact: true }).click();
  await expect(page).toHaveURL(/\/yc-dashboard\/healthcare\/rcm$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Medical billing, claims & prior auth");
  await expect(page.getByText("Get providers paid")).toBeVisible();
  await expect(page.locator("table.companies tbody tr")).toHaveCount(12);
});

test("the sidebar tree leads to a group and marks it active", async ({ page }) => {
  await page.goto("./");
  const rail = page.getByRole("navigation", { name: "Industries and groups" });
  await rail.getByRole("button", { name: "Expand Defense, aerospace & space" }).click();
  await rail.getByRole("link", { name: /Counter-drone & air defense/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Counter-drone & air defense");
  await expect(rail.getByRole("link", { name: /Counter-drone & air defense/ })).toHaveClass(/active/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(11);
});

test("filters narrow the table and live in the URL", async ({ page }) => {
  await page.goto("./healthcare/rcm");
  await page.getByRole("button", { name: "X26", exact: true }).click();
  await expect(page).toHaveURL(/batch=X26/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);

  await page.getByRole("button", { name: "Form", exact: true }).click();
  await page.getByLabel(/^Agent/).click();
  await expect(page.getByLabel(/^Agent/)).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/form=agent/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);

  await page.reload();
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("table.companies tbody tr")).toHaveCount(12);

  await page.getByRole("searchbox", { name: "Filter companies by keyword" }).fill("prior auth");
  await expect(page).toHaveURL(/q=prior\+auth/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);
  await expect(page.locator("table.companies tbody tr", { hasText: "ClaimGlide" })).toBeVisible();
});

test("a company opens in the drawer with links and its closest companies", async ({ page }) => {
  await page.goto("./healthcare/rcm");
  await page.getByRole("button", { name: "Taiga", exact: true }).click();
  await expect(page).toHaveURL(/company=taiga/);
  const drawer = page.getByRole("complementary", { name: "Taiga details" });
  await expect(drawer.getByRole("link", { name: "Website" })).toHaveAttribute("href", /^https:\/\//);
  await expect(drawer.getByRole("link", { name: "YC profile" })).toHaveAttribute("href", "https://www.ycombinator.com/companies/taiga");
  await expect(drawer.getByText("Closest in this group")).toBeVisible();
  await expect(drawer.locator(".neighbours li").first()).toBeVisible();

  await drawer.locator(".neighbours button").first().click();
  await expect(page).not.toHaveURL(/company=taiga/);

  await page.keyboard.press("Escape");
  await expect(page.locator(".drawer")).toHaveCount(0);
  await expect(page).not.toHaveURL(/company=/);
});

test("the drawer links to the company's group only when that group is not already open", async ({ page }) => {
  await page.goto("./healthcare/rcm?company=taiga");
  const drawer = page.getByRole("complementary", { name: "Taiga details" });
  await expect(drawer.getByText("Closest in this group")).toBeVisible();
  await expect(drawer.locator(".group-card")).toHaveCount(0);

  await page.goto("./healthcare?company=taiga");
  await expect(drawer.locator(".group-card")).toBeVisible();
});

test("j and k move through the table", async ({ page }) => {
  await page.goto("./healthcare/dental");
  const rows = page.locator("table.companies tbody tr");
  await expect(rows).toHaveCount(6);
  const selected = page.locator("table.companies tbody tr.selected .company-name");
  await page.keyboard.press("j");
  await expect(selected).toHaveText(await rows.nth(0).locator(".company-name").innerText());
  await page.keyboard.press("j");
  await expect(selected).toHaveText(await rows.nth(1).locator(".company-name").innerText());
  await page.keyboard.press("k");
  await expect(selected).toHaveText(await rows.nth(0).locator(".company-name").innerText());
});

test("companies can be compared side by side", async ({ page }) => {
  await page.goto("./healthcare/rcm?company=taiga");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("button", { name: "ClaimGlide", exact: true }).click();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("link", { name: /Compare/ })).toContainText("2");

  await page.getByRole("link", { name: /Compare/ }).click();
  await expect(page).toHaveURL(/\/compare\?.*cmp=/);
  const head = page.locator("table.compare thead");
  await expect(head).toContainText("Taiga");
  await expect(head).toContainText("ClaimGlide");
  await page.getByRole("button", { name: "Remove Taiga from compare" }).click();
  await expect(head).not.toContainText("Taiga");
});

test("the industry page lists its groups with why they belong together", async ({ page }) => {
  await page.goto("./healthcare");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Healthcare");
  const tile = page.locator(".group-tile", { hasText: "Dental practice software" });
  await expect(tile).toContainText("Software and agents built only for dental practices.");
  await expect(tile.locator(".group-tile-count")).toHaveText("6");
  await tile.click();
  await expect(page).toHaveURL(/\/healthcare\/dental/);
});

test("an unknown group shows a clear message", async ({ page }) => {
  await page.goto("./healthcare/not-a-group");
  await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
});

test("the layout fills the whole window", async ({ page }) => {
  await page.goto("./healthcare/rcm");
  const box = await page.locator(".shell").boundingBox();
  const size = page.viewportSize()!;
  expect(box).toMatchObject({ x: 0, y: 0, width: size.width, height: size.height });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
});

test("the top bar fits on one line at every desktop width, folding the batch chips into a menu when needed", async ({ page }) => {
  await page.goto("./?form=agent&hiring=1&cmp=1");
  const bar = page.locator(".topbar");
  for (const width of [1024, 1180, 1280, 1366, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => bar.evaluate((el) => el.scrollWidth - el.clientWidth), { message: `width ${width}` }).toBe(0);
  }

  await page.setViewportSize({ width: 1920, height: 900 });
  await expect(page.getByRole("group", { name: "Batch" }).getByRole("button", { name: "X26", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.getByRole("group", { name: "Batch" })).toHaveCount(0);
  await page.getByRole("button", { name: "Batch", exact: true }).click();
  await page.getByLabel(/^X26/).click();
  await expect(page.getByLabel(/^X26/)).toBeChecked();
  await expect(page).toHaveURL(/batch=X26/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Batch/ })).toContainText("1");
});

test("an upcoming batch is marked as still filling up", async ({ page }) => {
  const data = JSON.parse(readFileSync(new URL("./fixtures/dataset.json", import.meta.url), "utf8"));
  await page.route("**/data/dataset.json", (route) => route.fulfill({ json: { ...data, upcoming: "F26" } }));
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("./");
  await expect(page.getByText("Winter 2025 to Summer 2026, and the first Fall 2026 companies.", { exact: false })).toBeVisible();
  const chip = page.getByRole("group", { name: "Batch" }).getByRole("button", { name: "F26", exact: true });
  await expect(chip).toHaveClass(/upcoming/);
  await expect(chip).toHaveAttribute("title", "Fall 2026: starts soon, YC is still adding companies");
});

test("a heatmap cell shows its companies on hover and opens them on click", async ({ page }) => {
  await page.goto("./");
  const row = page.locator(".heatmap tr", { has: page.getByRole("link", { name: "Medical billing, claims & prior auth", exact: true }) });
  const cell = row.getByRole("link", { name: /Medical billing, claims & prior auth, Spring 2026: 3 companies/ });
  await cell.hover();
  const card = page.getByRole("tooltip");
  await expect(card).toContainText("Spring 2026 · 3 companies");
  await expect(card.locator("li")).toHaveCount(3);
  await expect(card).toContainText("Taiga");
  const [c, k] = [(await cell.boundingBox())!, (await card.boundingBox())!];
  const nextTo = Math.abs(k.y - (c.y + c.height)) <= 12 || Math.abs(k.y + k.height - c.y) <= 12;
  expect(nextTo, "card touches the cell above or below").toBe(true);
  expect(k.x).toBeLessThanOrEqual(c.x + c.width / 2);
  expect(k.x + k.width).toBeGreaterThanOrEqual(c.x + c.width / 2);

  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);

  await cell.click();
  await expect(page).toHaveURL(/\/healthcare\/rcm\?batch=X26$/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);
});
