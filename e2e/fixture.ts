import { readFileSync } from "node:fs";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import type { Dataset } from "../src/lib/types";

export const dataset = JSON.parse(readFileSync(new URL("./fixtures/dataset.json", import.meta.url), "utf8")) as Dataset;

export async function serveData(target: Page | BrowserContext, data: Dataset): Promise<void> {
  const light = { ...data, companies: data.companies.map((c) => ({ ...c, description: "" })) };
  const descriptions = Object.fromEntries(data.companies.map((c) => [c.id, c.description]));
  await target.route("**/data/companies.json", (route) => route.fulfill({ json: light }));
  await target.route("**/data/descriptions.json", (route) => route.fulfill({ json: descriptions }));
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.hostname === "localhost" ? route.continue() : route.abort();
    });
    await serveData(page.context(), dataset);
    await provide(page);
  },
});

export { expect };
