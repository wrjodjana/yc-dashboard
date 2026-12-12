import { expect, test } from "vitest";
import { parseBatch } from "./batches.ts";
import { FeedCompany } from "./feed.ts";
import { embeddingText, normalise } from "./normalise.ts";

const raw = FeedCompany.parse({
  id: 1,
  name: " Menza ",
  slug: "menza",
  small_logo_thumb_url: "/company/thumb/missing.png",
  website: "menza.ai",
  all_locations: "London,  England",
  long_description: "Menza is the AI data analyst\nfor consumer brands.",
  one_liner: "The AI data analyst for consumer brands",
  team_size: null,
  industry: "B2B",
  subindustry: "B2B -> Analytics",
  tags: ["AI"],
  isHiring: false,
  batch: "Winter 2026",
  status: "Active",
  url: "https://www.ycombinator.com/companies/menza",
  extra_field: "ignored",
});

test("normalise cleans text, links and logos", () => {
  const c = normalise(raw, parseBatch("winter-2026")!);
  expect(c).toMatchObject({
    name: "Menza",
    batch: "W26",
    website: "https://menza.ai/",
    logo: null,
    location: "London, England",
    description: "Menza is the AI data analyst for consumer brands.",
    teamSize: null,
  });
});

test("embedding text joins what the company does", () => {
  const c = normalise(raw, parseBatch("winter-2026")!);
  expect(embeddingText(c)).toBe("Menza. The AI data analyst for consumer brands. Menza is the AI data analyst for consumer brands. AI");
});

test("feed changes that break the shape fail loudly", () => {
  expect(() => FeedCompany.parse({ ...raw, status: "Gone" })).toThrow();
});
