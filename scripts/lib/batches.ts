import type { BatchCode } from "../../src/lib/types.ts";

const SEASONS = [
  { name: "winter", code: "W", startMonth: 0 },
  { name: "spring", code: "X", startMonth: 3 },
  { name: "summer", code: "S", startMonth: 5 },
  { name: "fall", code: "F", startMonth: 8 },
] as const;

export type Batch = {
  slug: string;
  code: BatchCode;
  label: string;
  start: Date;
};

export function parseBatch(slug: string): Batch | null {
  const match = /^(winter|spring|summer|fall)-(\d{4})$/.exec(slug);
  if (!match) return null;
  const season = SEASONS.find((s) => s.name === match[1])!;
  const year = Number(match[2]);
  return {
    slug,
    code: `${season.code}${year % 100}` as BatchCode,
    label: `${season.name[0]!.toUpperCase()}${season.name.slice(1)} ${year}`,
    start: new Date(Date.UTC(year, season.startMonth, 1)),
  };
}

export function recentBatches(slugs: string[], now: Date, count: number): Batch[] {
  return slugs
    .map(parseBatch)
    .filter((b): b is Batch => b !== null && b.start <= now)
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .slice(0, count)
    .reverse();
}
