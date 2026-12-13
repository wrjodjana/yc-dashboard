import { expect, test } from "./fixture";

const rows = "table.companies tbody tr";

test("starred companies and groups stay after a reload and show on the Saved page", async ({ page }) => {
  await page.goto("./healthcare/rcm");
  const rail = page.getByRole("navigation", { name: "Industries and groups" });
  const savedLink = rail.getByRole("link", { name: /^Saved/ });
  await expect(savedLink).toHaveText("Saved");

  const groupStar = page.getByRole("button", { name: "Save Medical billing, claims & prior auth" });
  await groupStar.click();
  await expect(groupStar).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Taiga", exact: true }).click();
  const drawer = page.getByRole("complementary", { name: "Taiga details" });
  await drawer.getByRole("button", { name: "Save Taiga" }).click();
  await expect(page.locator(rows, { hasText: "Taiga" }).getByRole("button", { name: "Save Taiga" })).toHaveAttribute("aria-pressed", "true");
  await expect(savedLink).toHaveText("Saved2");

  await page.reload();
  await expect(savedLink).toHaveText("Saved2");
  await savedLink.click();
  await expect(page).toHaveURL(/\/yc-dashboard\/saved/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saved");
  await expect(page.locator(".saved-tile", { hasText: "Medical billing, claims & prior auth" })).toContainText("12 companies");
  await expect(page.locator(rows)).toHaveCount(1);
  await expect(page.locator(rows)).toContainText("Taiga");

  await page.locator(rows).getByRole("button", { name: "Save Taiga" }).click();
  await expect(page.locator(rows)).toHaveCount(0);
  await page.locator(".saved-tile").getByRole("button", { name: "Save Medical billing, claims & prior auth" }).click();
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await expect(savedLink).toHaveText("Saved");
});

test("an industry can be saved from its page", async ({ page }) => {
  await page.goto("./healthcare");
  await page.getByRole("button", { name: "Save Healthcare" }).click();
  await page.goto("./saved");
  await expect(page.locator(".saved-tile", { hasText: "Healthcare" })).toBeVisible();
});

test("a star in one tab shows in another tab", async ({ page }) => {
  await page.goto("./saved");
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  const other = await page.context().newPage();
  await other.goto("./healthcare/rcm?company=taiga");
  await other.getByRole("complementary", { name: "Taiga details" }).getByRole("button", { name: "Save Taiga" }).click();
  await expect(page.locator(rows)).toContainText("Taiga");
});

test("saved items that left the data can be removed", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("yc-groups:saved", JSON.stringify({ v: 1, companies: [999999, 31418], groups: ["gone"], industries: [] }));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("./saved");
  const notice = page.getByRole("status");
  await expect(notice).toContainText("2 saved items are no longer in the data");
  await expect(page.locator(rows)).toHaveCount(1);
  await notice.getByRole("button", { name: "Remove them" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.locator(rows)).toContainText("Taiga");
});
