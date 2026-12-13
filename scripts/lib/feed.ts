import { z } from "zod";
import type { Batch, FeedBatch } from "./batches.ts";

const FEED = "https://yc-oss.github.io/api";

const Meta = z.object({
  last_updated: z.string(),
  batches: z.record(z.string(), z.object({ count: z.number(), api: z.string() })),
});

export const FeedCompany = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  small_logo_thumb_url: z.string().nullish(),
  website: z.string().nullish(),
  all_locations: z.string().nullish(),
  long_description: z.string().nullish(),
  one_liner: z.string().nullish(),
  team_size: z.number().nullish(),
  industry: z.string(),
  subindustry: z.string(),
  tags: z.array(z.string()),
  isHiring: z.boolean(),
  batch: z.string(),
  status: z.enum(["Active", "Inactive", "Acquired", "Public"]),
  url: z.string(),
});

export type FeedCompany = z.infer<typeof FeedCompany>;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.json();
}

export async function fetchBatchList(): Promise<FeedBatch[]> {
  const meta = Meta.parse(await getJson(`${FEED}/meta.json`));
  return Object.entries(meta.batches).map(([slug, b]) => ({ slug, count: b.count }));
}

export async function fetchBatch(batch: Batch): Promise<FeedCompany[]> {
  return z.array(FeedCompany).parse(await getJson(`${FEED}/batches/${batch.slug}.json`));
}
