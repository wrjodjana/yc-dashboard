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

export type FeedBatch = { slug: string; count: number };

export type BatchWindow = { batches: Batch[]; upcoming: Batch | null };

function nextSlug(b: Batch): string {
  const i = SEASONS.findIndex((s) => s.code === b.code[0]);
  const year = b.start.getUTCFullYear() + (i === SEASONS.length - 1 ? 1 : 0);
  return `${SEASONS[(i + 1) % SEASONS.length]!.name}-${year}`;
}

export function batchWindow(feed: FeedBatch[], now: Date, count: number): BatchWindow {
  const started = feed
    .map((f) => parseBatch(f.slug))
    .filter((b): b is Batch => b !== null && b.start <= now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .slice(-count);
  const last = started.at(-1);
  const next = last && feed.find((f) => f.slug === nextSlug(last) && f.count > 0);
  const upcoming = next ? parseBatch(next.slug) : null;
  return { batches: upcoming ? [...started, upcoming] : started, upcoming };
}
