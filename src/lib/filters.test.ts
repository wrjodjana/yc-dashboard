import { describe, expect, test } from "vitest";
import { NO_FILTERS, matches, readFilters, relevance, writeFilters } from "./filters";
import type { Company } from "./types";

const company: Company = {
  id: 1,
  slug: "acme",
  name: "Acme",
  oneLiner: "AI agents for dental billing",
  description: "Acme automates insurance claims for dental clinics.",
  batch: "W26",
  website: "https://acme.dev/",
  ycUrl: "https://www.ycombinator.com/companies/acme",
  logo: null,
  teamSize: 3,
  location: "San Francisco",
  isHiring: true,
  status: "Active",
  ycIndustry: "Healthcare",
  tags: ["AI"],
  group: "healthcare-billing",
  form: "agent",
  suggested: false,
  neighbours: [],
};

describe("URL filters", () => {
  test("round-trip through the query string", () => {
    const params = new URLSearchParams("years=2022-&batch=W26,S26&form=agent&status=Active&hiring=1&team=1-3&q=dental&company=acme");
    const f = readFilters(params);
    expect(f).toEqual({ q: "dental", years: { from: 2022, to: null }, batches: ["W26", "S26"], forms: ["agent"], status: ["Active"], hiring: true, team: "1-3" });
    expect(writeFilters(new URLSearchParams("company=acme"), f).toString()).toBe("company=acme&q=dental&years=2022-&batch=W26%2CS26&form=agent&status=Active&hiring=1&team=1-3");
  });

  test("drop empty and unknown values", () => {
    expect(readFilters(new URLSearchParams("team=huge&batch=&status=Sleeping&years=soon"))).toEqual(NO_FILTERS);
  });
});

describe("matches", () => {
  const none = NO_FILTERS;

  test("every word of the search must appear", () => {
    expect(matches(company, { ...none, q: "dental claims" })).toBe(true);
    expect(matches(company, { ...none, q: "dental crypto" })).toBe(false);
  });

  test("filters combine", () => {
    expect(matches(company, { ...none, batches: ["W26"], forms: ["agent"], hiring: true, team: "1-3" })).toBe(true);
    expect(matches(company, { ...none, batches: ["S26"] })).toBe(false);
    expect(matches(company, { ...none, team: "11-50" })).toBe(false);
    expect(matches({ ...company, teamSize: null }, { ...none, team: "1-3" })).toBe(false);
  });

  test("years and status narrow the list", () => {
    expect(matches(company, { ...none, years: { from: 2022, to: null } })).toBe(true);
    expect(matches(company, { ...none, years: { from: 2015, to: 2019 } })).toBe(false);
    expect(matches(company, { ...none, status: ["Acquired", "Public"] })).toBe(false);
  });
});

test("a search ranks names above one-liners, tags and descriptions", () => {
  const scores = ["acme", "ac", "dental billing", "ai agents", "clinics"].map((q) => relevance(company, q));
  expect(scores).toEqual([5, 4, 2, 2, 0]);
  expect(relevance({ ...company, name: "Big Acme" }, "acme")).toBe(3);
});
