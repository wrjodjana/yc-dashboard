import type { BatchCode, Company, Form, Status } from "./types";
import { inSpan, readSpan, writeSpan, yearOf, type Span } from "./years";

export type TeamBucket = "1-3" | "4-10" | "11-50" | "51-200" | "201+";

export type Filters = {
  q: string;
  years: Span | null;
  batches: BatchCode[];
  forms: Form[];
  status: Status[];
  hiring: boolean;
  team: TeamBucket | null;
};

export const NO_FILTERS: Filters = { q: "", years: null, batches: [], forms: [], status: [], hiring: false, team: null };

export const STATUSES: Status[] = ["Active", "Acquired", "Public", "Inactive"];

const TEAM_RANGE: Record<TeamBucket, [number, number]> = {
  "1-3": [0, 3],
  "4-10": [4, 10],
  "11-50": [11, 50],
  "51-200": [51, 200],
  "201+": [201, Infinity],
};

export const TEAM_BUCKETS = Object.keys(TEAM_RANGE) as TeamBucket[];

const list = <T extends string>(raw: string | null): T[] => (raw ? (raw.split(",").filter(Boolean) as T[]) : []);

export function readFilters(params: URLSearchParams): Filters {
  const team = params.get("team");
  return {
    q: params.get("q") ?? "",
    years: readSpan(params.get("years")),
    batches: list<BatchCode>(params.get("batch")),
    forms: list<Form>(params.get("form")),
    status: list<Status>(params.get("status")).filter((s) => STATUSES.includes(s)),
    hiring: params.get("hiring") === "1",
    team: TEAM_BUCKETS.includes(team as TeamBucket) ? (team as TeamBucket) : null,
  };
}

export function writeFilters(params: URLSearchParams, f: Filters): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
  set("q", f.q);
  set("years", writeSpan(f.years));
  set("batch", f.batches.join(","));
  set("form", f.forms.join(","));
  set("status", f.status.join(","));
  set("hiring", f.hiring ? "1" : "");
  set("team", f.team ?? "");
  return next;
}

export function inTeam(size: number | null, bucket: TeamBucket): boolean {
  if (size === null) return false;
  const [min, max] = TEAM_RANGE[bucket];
  return size >= min && size <= max;
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

const texts = new WeakMap<Company, string>();

function textOf(c: Company): string {
  const known = texts.get(c);
  if (known !== undefined) return known;
  const text = fold(`${c.name}\n${c.oneLiner}\n${c.tags.join(" ")}\n${c.description}`);
  texts.set(c, text);
  return text;
}

const wordsOf = (q: string) => fold(q).split(/\s+/).filter(Boolean);

export function relevance(c: Company, q: string): number {
  const phrase = fold(q).trim();
  const [name = "", oneLiner = "", tags = ""] = textOf(c).split("\n");
  if (name === phrase) return 5;
  if (name.startsWith(phrase)) return 4;
  const words = wordsOf(q);
  if (words.every((w) => name.includes(w))) return 3;
  if (words.every((w) => name.includes(w) || oneLiner.includes(w))) return 2;
  return words.every((w) => name.includes(w) || oneLiner.includes(w) || tags.includes(w)) ? 1 : 0;
}

export function matches(c: Company, f: Filters): boolean {
  if (!inSpan(yearOf(c.batch), f.years)) return false;
  if (f.batches.length && !f.batches.includes(c.batch)) return false;
  if (f.forms.length && !f.forms.includes(c.form)) return false;
  if (f.status.length && !f.status.includes(c.status)) return false;
  if (f.hiring && !c.isHiring) return false;
  if (f.team && !inTeam(c.teamSize, f.team)) return false;
  if (f.q) {
    const text = textOf(c);
    return wordsOf(f.q).every((word) => text.includes(word));
  }
  return true;
}

export const hasFilters = (f: Filters) => Boolean(f.q || f.years || f.batches.length || f.forms.length || f.status.length || f.hiring || f.team);
