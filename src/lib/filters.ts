import type { BatchCode, Company, Form } from "./types";

export type TeamBucket = "1-3" | "4-10" | "11+";

export type Filters = {
  q: string;
  batches: BatchCode[];
  forms: Form[];
  hiring: boolean;
  team: TeamBucket | null;
};

export const TEAM_BUCKETS: TeamBucket[] = ["1-3", "4-10", "11+"];

const list = <T extends string>(raw: string | null): T[] => (raw ? (raw.split(",").filter(Boolean) as T[]) : []);

export function readFilters(params: URLSearchParams): Filters {
  const team = params.get("team");
  return {
    q: params.get("q") ?? "",
    batches: list<BatchCode>(params.get("batch")),
    forms: list<Form>(params.get("form")),
    hiring: params.get("hiring") === "1",
    team: TEAM_BUCKETS.includes(team as TeamBucket) ? (team as TeamBucket) : null,
  };
}

export function writeFilters(params: URLSearchParams, f: Filters): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
  set("q", f.q);
  set("batch", f.batches.join(","));
  set("form", f.forms.join(","));
  set("hiring", f.hiring ? "1" : "");
  set("team", f.team ?? "");
  return next;
}

export function inTeam(size: number | null, bucket: TeamBucket): boolean {
  if (size === null) return false;
  if (bucket === "1-3") return size <= 3;
  if (bucket === "4-10") return size >= 4 && size <= 10;
  return size >= 11;
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function matches(c: Company, f: Filters): boolean {
  if (f.batches.length && !f.batches.includes(c.batch)) return false;
  if (f.forms.length && !f.forms.includes(c.form)) return false;
  if (f.hiring && !c.isHiring) return false;
  if (f.team && !inTeam(c.teamSize, f.team)) return false;
  if (f.q) {
    const hay = fold(`${c.name} ${c.oneLiner} ${c.description} ${c.tags.join(" ")}`);
    return fold(f.q).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
  }
  return true;
}

export const hasFilters = (f: Filters) => Boolean(f.q || f.batches.length || f.forms.length || f.hiring || f.team);
