import type { Page } from "@playwright/test";
import { dataset, expect, serveData, test } from "./fixture";

const years = (page: Page) => page.getByRole("group", { name: "Years" });
const count = (page: Page) => page.locator(".kpi").first();

test("the overview shows groups by batch and opens a group", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "What YC companies are building" })).toBeVisible();
  await expect(count(page)).toContainText("63");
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
  await years(page).getByRole("button", { name: "2 years" }).click();
  await expect(page).toHaveURL(/years=2025-/);
  await page.getByRole("button", { name: "Spring 2026: 3 companies" }).click();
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

  await page.getByRole("searchbox", { name: "Search companies by keyword" }).fill("prior auth");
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

test("the top bar fits on one line at every desktop width, folding the year buttons into the menu when needed", async ({ page }) => {
  await page.goto("./?form=agent&hiring=1&cmp=1&years=2015-2019");
  const bar = page.locator(".topbar");
  for (const width of [1024, 1180, 1280, 1366, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => bar.evaluate((el) => el.scrollWidth - el.clientWidth), { message: `width ${width}` }).toBe(0);
  }
  await expect(years(page)).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(years(page)).toHaveCount(0);
  await page.getByRole("button", { name: "2015 – 2019" }).click();
  await years(page).getByRole("button", { name: "5 years" }).click();
  await expect(page).toHaveURL(/years=2022-/);
});

test("the year buttons narrow every page to the last years", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByText("Summer 2005 to Fall 2026.", { exact: false })).toBeVisible();
  await expect(page.locator(".heatmap thead")).toContainText("2009");

  await years(page).getByRole("button", { name: "5 years" }).click();
  await expect(page).toHaveURL(/years=2022-/);
  await expect(count(page)).toContainText("55");
  await expect(page.getByText("Winter 2022 to Fall 2026.", { exact: false })).toBeVisible();

  await page.getByRole("navigation", { name: "Industries and groups" }).getByRole("link", { name: /^Consumer/ }).click();
  await expect(page.getByText("No companies match these filters.")).toBeVisible();
  await years(page).getByRole("button", { name: "All years" }).click();
  await expect(page.locator("table.companies tbody tr")).toContainText(["DoorDash", "Airbnb", "Dropbox", "Twitch", "Reddit"]);
});

test("dragging across the years picks a range, and the lists set it exactly", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Pick years" }).click();
  const bars = page.getByRole("group", { name: "Companies per year" });
  const [from, to] = [(await bars.getByRole("button", { name: /^2012/ }).boundingBox())!, (await bars.getByRole("button", { name: /^2007/ }).boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 5 });
  await expect(page.locator(".year-range-head")).toContainText("2007 – 2012");
  await page.mouse.up();
  await expect(page).toHaveURL(/years=2007-2012/);
  await expect(count(page)).toContainText("5");

  await page.getByRole("combobox", { name: "To", exact: true }).selectOption("2009");
  await expect(page).toHaveURL(/years=2007-2009/);

  await bars.getByRole("button", { name: /^2009/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/years=2009(&|$)/);

  await page.getByRole("group", { name: "Batches" }).getByRole("button", { name: "W09" }).click();
  await expect(page).toHaveURL(/batch=W09/);
  await expect(count(page)).toContainText("1");
});

test("a year in a chart opens its batches", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Show only 2026", exact: true }).click();
  await expect(page).toHaveURL(/years=2026$/);
  await expect(page.locator(".heatmap thead th")).toHaveText(["Group", "W26", "X26", "S26", "F26", "Total"]);
});

test("a search lists the company with that name first", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("stripe");
  await expect(page.locator("table.companies tbody .company-name").first()).toHaveText("Stripe");

  await page.getByRole("searchbox").fill("zzzz");
  await expect(page.getByText("No companies match these filters.")).toBeVisible();
  await expect(page.locator(".heatmap")).toHaveCount(0);
});

test("the status filter shows what became of older companies", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page.getByLabel("Public", { exact: true }).click();
  await expect(page).toHaveURL(/status=Public/);
  const listed = dataset.companies.filter((c) => c.status === "Public").length;
  await expect(count(page)).toContainText(String(listed));
});

test("an upcoming batch is marked as still filling up", async ({ page }) => {
  await serveData(page, { ...dataset, upcoming: "F26" });
  await page.goto("./?years=2025-");
  await expect(page.getByText("Winter 2025 to Summer 2026, and the first Fall 2026 companies.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Pick years" }).click();
  const chip = page.getByRole("group", { name: "Batches" }).getByRole("button", { name: "F26", exact: true });
  await expect(chip).toHaveClass(/upcoming/);
  await expect(chip).toHaveAttribute("title", "Fall 2026: starts soon, YC is still adding companies");
});

test("a long table loads more rows as you scroll", async ({ page }) => {
  const [first] = dataset.companies;
  const many = Array.from({ length: 250 }, (_, i) => ({ ...first!, id: 900000 + i, slug: `copy-${i}`, name: `Copy ${i}`, group: "rcm" }));
  await serveData(page, { ...dataset, companies: [...dataset.companies, ...many] });
  await page.goto("./healthcare/rcm");
  const rows = page.locator("table.companies tbody tr");
  await expect(rows).toHaveCount(100);
  await expect(async () => {
    await page.locator(".main").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(rows).toHaveCount(262, { timeout: 300 });
  }).toPass();
  await expect(page.getByRole("button", { name: /^Show more/ })).toHaveCount(0);
});

test("a heatmap cell shows its companies on hover and opens them on click", async ({ page }) => {
  await page.goto("./?years=2025-");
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
  await expect(page).toHaveURL(/\/healthcare\/rcm\?years=2025-&batch=X26$/);
  await expect(page.locator("table.companies tbody tr")).toHaveCount(3);
});
