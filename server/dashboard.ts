import { companyRecord } from "../src/lib/companyRecord.ts";
import { FORM_LABEL, FORMS, batchName } from "../src/lib/labels.ts";
import type { Company, Dataset, Group } from "../src/lib/types.ts";

const MAX_AGE = 60 * 60 * 1000;
const REVIEW: Group = { id: "needs-review", industry: "needs-review", name: "Needs review", why: "New companies that do not match any group well yet." };

export type Dashboard = {
  companies: Company[];
  bySlug: Map<string, Company>;
  byId: Map<number, Company>;
  groupOf: (c: Company) => Group;
  industryName: (id: string) => string;
  groups: Group[];
  batches: string[];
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
  const perBatch = (companies: Company[]) => dataset.batches.map((b) => companies.filter((c) => c.batch === b).length).join(" ");
  const members = new Map<string, Company[]>();
  for (const c of dataset.companies) members.set(groupOf(c).id, [...(members.get(groupOf(c).id) ?? []), c]);
  const lines = [
    `<dashboard built="${dataset.builtAt.slice(0, 10)}" companies="${dataset.companies.length}">`,
    `Batches, oldest first: ${dataset.batches.map((b) => `${b} = ${batchName(b)}${b === dataset.upcoming ? " (not started, YC is still adding companies)" : ""}`).join("; ")}`,
    `Companies per batch, in that order: ${perBatch(dataset.companies)}`,
    `Product forms: ${FORMS.map((f) => `${f} = ${FORM_LABEL[f]} (${dataset.companies.filter((c) => c.form === f).length})`).join("; ")}`,
    "Each industry lists its groups as: id | name | companies | companies per batch | what they do",
  ];
  for (const [id, name] of industries) {
    const own = groups.filter((g) => g.industry === id && members.has(g.id));
    const all = own.flatMap((g) => members.get(g.id)!);
    if (!all.length) continue;
    lines.push(`\n${name} (id ${id}): ${all.length} companies, per batch ${perBatch(all)}`);
    for (const g of own) lines.push(`${g.id} | ${g.name} | ${members.get(g.id)!.length} | ${perBatch(members.get(g.id)!)} | ${g.why}`);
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

export function findCompanies(d: Dashboard, s: Search): string {
  const words = fold(s.query ?? "").split(/[^a-z0-9.+]+/).filter((w) => w.length > 1);
  const kept = d.companies.filter((c) => {
    const group = d.groupOf(c);
    return (
      (!s.industry || group.industry === s.industry) &&
      (!s.group || group.id === s.group) &&
      (!s.batches?.length || s.batches.includes(c.batch)) &&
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
  const unknown = [...r.batches, ...(r.compared_to ?? [])].filter((b) => !d.batches.includes(b));
  if (unknown.length) return `Unknown batches: ${unknown.join(", ")}. Use ${d.batches.join(", ")}.`;
  const count = (id: string, batches: string[]) => d.companies.filter((c) => c.group === id && batches.includes(c.batch)).length;
  const direction = r.order === "least" ? 1 : -1;
  const rows = d.groups
    .filter((g) => !r.industry || g.industry === r.industry)
    .map((g) => {
      const now = count(g.id, r.batches);
      const before = r.compared_to ? count(g.id, r.compared_to) : 0;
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

