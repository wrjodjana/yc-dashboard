import type { SearchResultBlockParam } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it, vi } from "vitest";
import type { Company, Dataset } from "../src/lib/types.ts";
import { DashboardError, buildDashboard, dashboardLoader } from "./dashboard.ts";
import { isPublicAddress, readPage, siteText, ycProfileText, type ReadPage } from "./pages.ts";
import { ToolInputError, chatTools } from "./tools.ts";

const acme: Company = {
  id: 1,
  slug: "acme",
  name: "Acme",
  oneLiner: "AI agents for dental billing",
  description: "Automates claims.",
  batch: "W26",
  website: "https://acme.dev/",
  ycUrl: "https://www.ycombinator.com/companies/acme",
  logo: null,
  teamSize: 3,
  location: "San Francisco",
  isHiring: true,
  status: "Active",
  ycIndustry: "Healthcare",
  tags: ["Dental"],
  group: "dental",
  form: "agent",
  suggested: false,
  neighbours: [2],
};
const beta: Company = { ...acme, id: 2, slug: "beta", name: "Beta Robots", oneLiner: "Robots for farms", description: "Helps dental labs too.", batch: "F25", website: null, teamSize: 12, isHiring: false, tags: [], group: "robots", form: "hardware", neighbours: [] };
const dataset: Dataset = {
  builtAt: "2026-12-01T00:00:00Z",
  batches: ["F25", "W26"],
  upcoming: "W26",
  industries: [
    { id: "health", name: "Healthcare" },
    { id: "robotics", name: "Robotics" },
  ],
  groups: [
    { id: "dental", industry: "health", name: "Dental", why: "Sell to dentists." },
    { id: "robots", industry: "robotics", name: "Farm robots", why: "Work on farms." },
  ],
  companies: [acme, beta],
};
const dashboard = buildDashboard(dataset);

const profile = (props: object) => `<div id="app" data-page="${JSON.stringify({ props }).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></div>`;

function run(name: string, input: unknown, readPage: ReadPage = async () => Promise.reject(new Error("no page"))) {
  return chatTools(dashboard, readPage)
    .find((t) => t.definition.name === name)!
    .run(input);
}

describe("overview", () => {
  it("gives every industry and group with its count per year", () => {
    expect(dashboard.overview).toContain("W26 = Winter 2026 (not started, YC is still adding companies)");
    expect(dashboard.overview).toContain("Healthcare (id health): 1 companies, per year 0 1");
    expect(dashboard.overview).toContain("robots | Farm robots | 1 | 1 0 | Work on farms.");
  });
});

describe("find_companies", () => {
  it("ranks name and one-liner matches above the description", async () => {
    const out = (await run("find_companies", { query: "dental" })) as string;
    expect(out).toMatch(/^2 companies match, best match first; 2 shown\./);
    expect(out.indexOf("acme |")).toBeLessThan(out.indexOf("beta |"));
  });

  it("combines filters and says when nothing matches", async () => {
    expect(await run("find_companies", { batches: ["F25"], min_team: 10 })).toContain("beta | Beta Robots | F25 | hardware | 12");
    expect(await run("find_companies", { group: "dental", hiring: false })).toMatch(/^No company matches/);
  });

  it("refuses unknown fields and values", async () => {
    await expect(run("find_companies", { forms: ["spaceship"] })).rejects.toThrow(ToolInputError);
    await expect(run("find_companies", { sector: "x" })).rejects.toThrow(ToolInputError);
  });
});

describe("rank_groups", () => {
  it("counts each group exactly and sorts by the change", async () => {
    const out = (await run("rank_groups", { batches: ["W26"], compared_to: ["F25"] })) as string;
    expect(((await run("rank_groups", { batches: ["2026"], compared_to: ["2025"] })) as string).split("\n").slice(1)).toEqual(out.split("\n").slice(1));
    expect(out.split("\n").slice(2)).toEqual(["dental | Dental | Healthcare | 0 | 1 | +1", "robots | Farm robots | Robotics | 1 | 0 | -1"]);
    expect(await run("rank_groups", { batches: ["W99"] })).toBe("Unknown batches or years: W99. Use years from 2025, 2026 or batches from F25, W26.");
  });
});

describe("read_companies", () => {
  it("gives the record with similar companies, and names slugs that do not exist", async () => {
    const out = (await run("read_companies", { slugs: ["acme", "nope"] })) as string;
    expect(out).toContain('<company name="Acme" slug="acme" batch="Winter 2026">');
    expect(out).toContain("Beta Robots (beta, F25): Robots for farms");
    expect(out).toContain('No company has the slug "nope"');
  });
});

describe("read_yc_profile", () => {
  it("returns founders, news and launches as a page Claude can cite", async () => {
    const urls: string[] = [];
    const html = profile({
      company: { name: "Acme", year_founded: 2025, linkedin_url: "https://linkedin.com/company/acme", founders: [{ full_name: "Ada \"A\" Byrne", title: "CEO", founder_bio: "Ran claims at R&D Co.", linkedin_url: "https://linkedin.com/in/ada" }] },
      newsItems: [{ title: "Acme raises $3M", url: "https://news.com/a", date: "Nov 2026" }],
      launches: [{ title: "Acme", tagline: "Claims, done", body: "Hello", created_at: "2026-11-02T00:00:00Z" }],
    });
    const [page] = (await run("read_yc_profile", { slug: "acme" }, async (url) => (urls.push(url), { url, html }))) as SearchResultBlockParam[];
    expect(urls).toEqual([acme.ycUrl]);
    expect(page).toMatchObject({ type: "search_result", source: acme.ycUrl, title: "Acme on Y Combinator", citations: { enabled: true } });
    const text = page!.content[0]!.text;
    expect(text).toContain("Founded: 2025");
    expect(text).toContain('- Ada "A" Byrne, CEO\n  Ran claims at R&D Co.\n  https://linkedin.com/in/ada');
    expect(text).toContain("- Nov 2026 | Acme raises $3M | https://news.com/a");
    expect(text).toContain("- 2026-11-02 Acme: Claims, done\nHello");
  });

  it("fails when the page holds no profile", async () => {
    expect(ycProfileText("<html></html>")).toBeNull();
    await expect(run("read_yc_profile", { slug: "acme" }, async (url) => ({ url, html: "" }))).rejects.toThrow(/No profile data/);
  });
});

describe("read_website", () => {
  it("reads only pages on the company's own website", async () => {
    const read: ReadPage = async (url) => ({ url, html: "<title>Prices</title><p>$5</p>" });
    expect(await run("read_website", { slug: "acme", path: "/pricing" }, read)).toMatchObject([{ source: "https://acme.dev/pricing", title: "Prices" }]);
    await expect(run("read_website", { slug: "acme", path: "//evil.com/x" }, read)).rejects.toThrow(ToolInputError);
    await expect(run("read_website", { slug: "nope" }, read)).rejects.toThrow(ToolInputError);
    expect(await run("read_website", { slug: "beta" }, read)).toBe("Beta Robots has no website on the dashboard.");
  });
});

describe("siteText", () => {
  it("keeps the words and own links, and drops scripts and markup", () => {
    const html = `<head><title>Acme &amp; Co</title><meta name="description" content="Claims, done"></head>
      <body><script>track("x")</script><h1>Hello</h1><p>Less&nbsp;<b>paper</b></p>
      <a href="/pricing">Pricing</a><a href="https://other.com/x">Other</a><a href="/a.png">Image</a></body>`;
    expect(siteText({ url: "https://acme.dev/", html })).toEqual({
      title: "Acme & Co",
      text: "Title: Acme & Co\nDescription: Claims, done\nHello\nLess paper\nPricing Other Image\nOther pages on this site: /pricing",
    });
  });
});

describe("readPage", () => {
  it("knows public addresses from internal ones", () => {
    for (const ip of ["8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.20.0.1", "192.168.1.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "nonsense"]) expect(isPublicAddress(ip), ip).toBe(false);
  });

  it("refuses internal names, plain addresses, ports and other protocols", async () => {
    await expect(readPage("http://localhost/")).rejects.toThrow(/no public address/);
    for (const url of ["http://127.0.0.1/", "http://[::1]/", "https://acme.dev:8443/", "file:///etc/passwd"]) await expect(readPage(url)).rejects.toThrow(/Refused/);
  });
});

describe("dashboardLoader", () => {
  it("loads once an hour and keeps the old data when a reload fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let time = 0;
    let up = true;
    const get = vi.fn(async () => (up ? Response.json(dataset) : new Response("", { status: 500 })));
    const load = dashboardLoader("https://x.test/", get, () => time);
    const first = await load();
    expect(await load()).toBe(first);
    expect(get).toHaveBeenCalledTimes(1);
    time = 2 * 60 * 60 * 1000;
    up = false;
    expect(await load()).toBe(first);
    expect(get).toHaveBeenCalledTimes(2);
    await expect(dashboardLoader("https://x.test/", get)()).rejects.toThrow(DashboardError);
  });
});
