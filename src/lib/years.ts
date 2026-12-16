import { batchTitle } from "./labels";
import type { BatchCode, Company, Dataset } from "./types";

export type Span = { from: number; to: number | null };

export const PRESETS = [10, 5, 2] as const;

const MAX_BATCH_COLUMNS = 16;
const TREND_BATCHES = 4;

export const yearOf = (batch: BatchCode) => 2000 + Number(batch.slice(1));

export function readSpan(raw: string | null): Span | null {
  const match = /^(20\d\d)(-)?(20\d\d)?$/.exec(raw ?? "");
  if (!match) return null;
  const from = Number(match[1]);
  if (!match[2]) return match[3] ? null : { from, to: from };
  if (!match[3]) return { from, to: null };
  const to = Number(match[3]);
  return to >= from ? { from, to } : null;
}

export function writeSpan(span: Span | null): string {
  if (!span) return "";
  if (span.to === null) return `${span.from}-`;
  return span.from === span.to ? String(span.from) : `${span.from}-${span.to}`;
}

export const inSpan = (year: number, span: Span | null) => !span || (year >= span.from && (span.to === null || year <= span.to));

export const sameSpan = (a: Span | null, b: Span | null) => writeSpan(a) === writeSpan(b);

export function yearsIn(batches: BatchCode[]): number[] {
  return [...new Set(batches.map(yearOf))].sort((a, b) => a - b);
}

export const started = ({ batches, upcoming }: Pick<Dataset, "batches" | "upcoming">) => batches.filter((b) => b !== upcoming);

export const thisYear = (dataset: Pick<Dataset, "batches" | "upcoming">) => Math.max(...started(dataset).map(yearOf));

export const lastYears = (n: number, latest: number): Span => ({ from: latest - n + 1, to: null });

export function pickSpan(a: number, b: number, years: number[]): Span | null {
  const [from, to] = a <= b ? [a, b] : [b, a];
  if (from === to) return { from, to };
  const open = to >= years.at(-1)!;
  if (open && from <= years[0]!) return null;
  return { from, to: open ? null : to };
}

export function spanLabel(span: Span | null, latest: number): string {
  if (!span) return "All years";
  const preset = PRESETS.find((n) => sameSpan(lastYears(n, latest), span));
  if (preset) return `Last ${preset} years`;
  if (span.to === null) return `Since ${span.from}`;
  return span.from === span.to ? String(span.from) : `${span.from} – ${span.to}`;
}

export type Period = { id: string; title: string; batches: BatchCode[]; year: number; isYear: boolean };

export function periodsOf(batches: BatchCode[], upcoming: BatchCode | null): Period[] {
  if (batches.length <= MAX_BATCH_COLUMNS) return batches.map((b) => ({ id: b, title: batchTitle(b, upcoming), batches: [b], year: yearOf(b), isYear: false }));
  return yearsIn(batches).map((year) => ({ id: String(year), title: String(year), batches: batches.filter((b) => yearOf(b) === year), year, isYear: true }));
}

export type Trend = { size: number; change: Map<string, number> };

export function trendOf(companies: Company[], batches: BatchCode[]): Trend {
  const size = Math.min(TREND_BATCHES, Math.floor(batches.length / 2));
  const change = new Map<string, number>();
  if (!size) return { size, change };
  const sign = new Map(batches.slice(-2 * size).map((b, i) => [b, i < size ? -1 : 1]));
  for (const c of companies) change.set(c.group, (change.get(c.group) ?? 0) + (sign.get(c.batch) ?? 0));
  return { size, change };
}
