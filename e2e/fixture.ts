import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";

const dataset = readFileSync(new URL("./fixtures/dataset.json", import.meta.url), "utf8");

export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost") return route.abort();
      if (url.pathname.endsWith("/data/dataset.json")) return route.fulfill({ body: dataset, contentType: "application/json" });
      return route.continue();
    });
    await provide(page);
  },
});

export { expect };
