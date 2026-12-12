import { describe, expect, test } from "vitest";
import { matches, readFilters, writeFilters } from "./filters";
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
    const params = new URLSearchParams("batch=W26,S26&form=agent&hiring=1&team=1-3&q=dental&company=acme");
    const f = readFilters(params);
    expect(f).toEqual({ q: "dental", batches: ["W26", "S26"], forms: ["agent"], hiring: true, team: "1-3" });
    expect(writeFilters(new URLSearchParams("company=acme"), f).toString()).toBe("company=acme&q=dental&batch=W26%2CS26&form=agent&hiring=1&team=1-3");
  });

  test("drop empty and unknown values", () => {
    expect(readFilters(new URLSearchParams("team=huge&batch="))).toEqual({ q: "", batches: [], forms: [], hiring: false, team: null });
  });
});

describe("matches", () => {
  const none = readFilters(new URLSearchParams());

  test("every word of the search must appear", () => {
    expect(matches(company, { ...none, q: "dental claims" })).toBe(true);
    expect(matches(company, { ...none, q: "dental crypto" })).toBe(false);
  });

  test("filters combine", () => {
    expect(matches(company, { ...none, batches: ["W26"], forms: ["agent"], hiring: true, team: "1-3" })).toBe(true);
    expect(matches(company, { ...none, batches: ["S26"] })).toBe(false);
    expect(matches(company, { ...none, team: "11+" })).toBe(false);
    expect(matches({ ...company, teamSize: null }, { ...none, team: "1-3" })).toBe(false);
  });
});
