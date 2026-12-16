import type { Batch } from "./batches.ts";
import type { FeedCompany } from "./feed.ts";

export type BaseCompany = {
  id: number;
  slug: string;
  name: string;
  oneLiner: string;
  description: string;
  batch: Batch["code"];
  website: string | null;
  ycUrl: string;
  logo: string | null;
  teamSize: number | null;
  location: string;
  isHiring: boolean;
  status: FeedCompany["status"];
  ycIndustry: string;
  tags: string[];
};

const MISSING_LOGO = /\/missing\.png$|^\/(company|avatars)\//;

function cleanUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    return new URL(withScheme).toString();
  } catch {
    return null;
  }
}

function cleanText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function normalise(company: FeedCompany, batch: Batch): BaseCompany {
  const logo = company.small_logo_thumb_url ?? null;
  return {
    id: company.id,
    slug: company.slug,
    name: cleanText(company.name),
    oneLiner: cleanText(company.one_liner),
    description: cleanText(company.long_description),
    batch: batch.code,
    website: cleanUrl(company.website),
    ycUrl: company.url,
    logo: logo && !MISSING_LOGO.test(logo) ? logo : null,
    teamSize: company.team_size ?? null,
    location: cleanText(company.all_locations),
    isHiring: company.isHiring,
    status: company.status,
    ycIndustry: company.subindustry,
    tags: company.tags,
  };
}

const MIN_TEXT = 16;

export const saysWhatItDoes = (c: BaseCompany) => c.oneLiner.length + c.description.length >= MIN_TEXT;

export function embeddingText(c: BaseCompany): string {
  return [c.name, c.oneLiner, c.description, c.tags.join(", ")]
    .map((part) => part.replace(/[.\s]+$/, ""))
    .filter(Boolean)
    .join(". ");
}
