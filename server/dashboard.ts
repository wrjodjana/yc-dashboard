import { companyRecord } from "../src/lib/companyRecord.ts";
import { FORM_LABEL, FORMS, batchName } from "../src/lib/labels.ts";
import type { BatchCode, Company, Dataset, Group } from "../src/lib/types.ts";
import { yearOf, yearsIn } from "../src/lib/years.ts";

const MAX_AGE = 60 * 60 * 1000;
const REVIEW: Group = { id: "needs-review", industry: "needs-review", name: "Needs review", why: "Companies that match no group well, or that YC lists without saying what they do." };

export type Dashboard = {
  companies: Company[];
  bySlug: Map<string, Company>;
  byId: Map<number, Company>;
  groupOf: (c: Company) => Group;
  industryName: (id: string) => string;
  groups: Group[];
  batches: BatchCode[];
  overview: string;
};

export type Search = {
  query?: string;
  industry?: string;
  group?: string;
  batches?: string[];
  forms?: string[];
  status?: string;
  hiring?: boolean;
  min_team?: number;
  max_team?: number;
  limit?: number;
};

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function buildDashboard(dataset: Dataset): Dashboard {
  const groups = new Map([...dataset.groups, REVIEW].map((g) => [g.id, g]));
  const industries = new Map([...dataset.industries, { id: REVIEW.id, name: REVIEW.name }].map((i) => [i.id, i.name]));
  const dashboard = {
    companies: dataset.companies,
    bySlug: new Map(dataset.companies.map((c) => [c.slug, c])),
    byId: new Map(dataset.companies.map((c) => [c.id, c])),
    groupOf: (c: Company) => groups.get(c.group) ?? REVIEW,
    industryName: (id: string) => industries.get(id) ?? id,
    groups: dataset.groups,
    batches: dataset.batches,
  };
  return { ...dashboard, overview: overview(dataset, dashboard.groupOf, [...groups.values()], industries) };
}

function overview(dataset: Dataset, groupOf: (c: Company) => Group, groups: Group[], industries: Map<string, string>): string {
  const years = yearsIn(dataset.batches);
  const perYear = (companies: Company[]) => {
    const counts = new Map<number, number>();
    for (const c of companies) counts.set(yearOf(c.batch), (counts.get(yearOf(c.batch)) ?? 0) + 1);
    return years.map((y) => counts.get(y) ?? 0).join(" ");
  };
  const members = new Map<string, Company[]>();
  for (const c of dataset.companies) members.set(groupOf(c).id, [...(members.get(groupOf(c).id) ?? []), c]);
  const lines = [
    `<dashboard built="${dataset.builtAt.slice(0, 10)}" companies="${dataset.companies.length}">`,
    `Batches, oldest first: ${dataset.batches.map((b) => `${b} = ${batchName(b)}${b === dataset.upcoming ? " (not started, YC is still adding companies)" : ""}`).join("; ")}`,
    `Years: ${years.join(" ")}`,
    `Companies per year, in that order: ${perYear(dataset.companies)}`,
    `Product forms: ${FORMS.map((f) => `${f} = ${FORM_LABEL[f]} (${dataset.companies.filter((c) => c.form === f).length})`).join("; ")}`,
    "Each industry lists its groups as: id | name | companies | companies per year | what they do",
  ];
  for (const [id, name] of industries) {
    const own = groups.filter((g) => g.industry === id && members.has(g.id));
    const all = own.flatMap((g) => members.get(g.id)!);
    if (!all.length) continue;
    lines.push(`\n${name} (id ${id}): ${all.length} companies, per year ${perYear(all)}`);
    for (const g of own) lines.push(`${g.id} | ${g.name} | ${members.get(g.id)!.length} | ${perYear(members.get(g.id)!)} | ${g.why}`);
  }
  return [...lines, "</dashboard>"].join("\n");
}

function score(d: Dashboard, c: Company, words: string[]): number {
  const group = d.groupOf(c);
  const fields: [string, number][] = [
    [c.name, 8],
    [c.oneLiner, 4],
    [c.tags.join(" "), 3],
    [`${group.name} ${d.industryName(group.industry)}`, 2],
    [c.location, 2],
    [c.description, 1],
  ];
  const folded = fields.map(([text, weight]) => [fold(text), weight] as const);
  return words.reduce((sum, word) => sum + Math.max(0, ...folded.map(([text, weight]) => (text.includes(word) ? weight : 0))), 0);
}

const isYear = (value: string) => /^20\d\d$/.test(value);

function expand(d: Dashboard, values: string[]): { batches: Set<string>; unknown: string[] } {
  const own = (v: string) => d.batches.filter((b) => (isYear(v) ? yearOf(b) === Number(v) : b === v));
  return { batches: new Set(values.flatMap(own)), unknown: values.filter((v) => !own(v).length) };
}

const unknownBatches = (d: Dashboard, unknown: string[]) => `Unknown batches or years: ${unknown.join(", ")}. Use years from ${yearsIn(d.batches).join(", ")} or batches from ${d.batches.join(", ")}.`;

export function findCompanies(d: Dashboard, s: Search): string {
  const { batches, unknown } = expand(d, s.batches ?? []);
  if (unknown.length) return unknownBatches(d, unknown);
  const words = fold(s.query ?? "").split(/[^a-z0-9.+]+/).filter((w) => w.length > 1);
  const kept = d.companies.filter((c) => {
    const group = d.groupOf(c);
    return (
      (!s.industry || group.industry === s.industry) &&
      (!s.group || group.id === s.group) &&
      (!batches.size || batches.has(c.batch)) &&
      (!s.forms?.length || s.forms.includes(c.form)) &&
      (!s.status || c.status === s.status) &&
      (s.hiring === undefined || c.isHiring === s.hiring) &&
      (s.min_team === undefined || (c.teamSize !== null && c.teamSize >= s.min_team)) &&
      (s.max_team === undefined || (c.teamSize !== null && c.teamSize <= s.max_team))
    );
  });
  const ranked = words.length
    ? kept
        .map((c) => ({ c, score: score(d, c, words) }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((r) => r.c)
    : kept;
  if (!ranked.length) return "No company matches. Use fewer filters or other words.";
  const shown = ranked.slice(0, s.limit ?? 25);
  return [
    `${ranked.length} companies match${words.length ? ", best match first" : ""}; ${shown.length} shown.`,
    "slug | name | batch | form | team | status | location | group id | one-liner",
    ...shown.map((c) => [c.slug, c.name, c.batch, c.form, c.teamSize ?? "?", c.status + (c.isHiring ? ", hiring" : ""), c.location || "?", d.groupOf(c).id, c.oneLiner].join(" | ")),
  ].join("\n");
}

export function rankGroups(d: Dashboard, r: { batches: string[]; compared_to?: string[]; industry?: string; order?: "most" | "least"; limit?: number }): string {
  const current = expand(d, r.batches);
  const earlier = expand(d, r.compared_to ?? []);
  const unknown = [...current.unknown, ...earlier.unknown];
  if (unknown.length) return unknownBatches(d, unknown);
  const count = (id: string, batches: Set<string>) => d.companies.filter((c) => c.group === id && batches.has(c.batch)).length;
  const direction = r.order === "least" ? 1 : -1;
  const rows = d.groups
    .filter((g) => !r.industry || g.industry === r.industry)
    .map((g) => {
      const now = count(g.id, current.batches);
      const before = r.compared_to ? count(g.id, earlier.batches) : 0;
      return { g, now, before, change: now - before };
    })
    .sort((a, b) => direction * (a.change - b.change) || direction * (a.now - b.now))
    .slice(0, r.limit ?? 20);
  if (!r.compared_to) return [`Companies in ${r.batches.join("+")}`, "group id | name | industry | companies", ...rows.map(({ g, now }) => [g.id, g.name, d.industryName(g.industry), now].join(" | "))].join("\n");
  return [
    `Companies in ${r.batches.join("+")} against ${r.compared_to.join("+")}, sorted by change in companies`,
    "group id | name | industry | before | now | change",
    ...rows.map(({ g, now, before, change }) => [g.id, g.name, d.industryName(g.industry), before, now, change > 0 ? `+${change}` : change].join(" | ")),
  ].join("\n");
}

export function readRecords(d: Dashboard, slugs: string[]): string {
  return slugs
    .map((slug) => {
      const c = d.bySlug.get(slug);
      if (!c) return `No company has the slug "${slug}". Find it with find_companies.`;
      const group = d.groupOf(c);
      const closest = c.neighbours.flatMap((id) => d.byId.get(id) ?? []).map((n) => `${n.name} (${n.slug}, ${n.batch}): ${n.oneLiner}`);
      return `${companyRecord(c, group, d.industryName(group.industry))}${closest.length ? `\nMost similar YC companies:\n${closest.join("\n")}` : ""}`;
    })
    .join("\n\n");
}

export class DashboardError extends Error {}

export function dashboardLoader(url: string, get: typeof fetch = fetch, now: () => number = Date.now): () => Promise<Dashboard> {
  let held: { at: number; dashboard: Dashboard } | undefined;
  return async () => {
    if (held && now() - held.at < MAX_AGE) return held.dashboard;
    try {
      const response = await get(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`status ${response.status}`);
      held = { at: now(), dashboard: buildDashboard((await response.json()) as Dataset) };
    } catch (error) {
      console.error("Could not load the dashboard data", error);
      if (!held) throw new DashboardError("Could not load the dashboard data", { cause: error });
    }
    return held.dashboard;
  };
}

