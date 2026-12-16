import { createContext, useContext, useEffect, useState } from "react";
import type { Company, Dataset, Descriptions, Group, Industry } from "./types";

export type Index = {
  dataset: Dataset;
  byId: Map<number, Company>;
  bySlug: Map<string, Company>;
  group: Map<string, Group>;
  industry: Map<string, Industry>;
  groupsOf: Map<string, Group[]>;
};

export const REVIEW_GROUP = "needs-review";

export function buildIndex(dataset: Dataset): Index {
  const groups: Group[] = [
    ...dataset.groups,
    { id: REVIEW_GROUP, industry: REVIEW_GROUP, name: "Needs review", why: "Companies that match no group well, or that YC lists without saying what they do." },
  ];
  const industries: Industry[] = [...dataset.industries, { id: REVIEW_GROUP, name: "Needs review" }];
  const groupsOf = new Map<string, Group[]>();
  for (const g of groups) groupsOf.set(g.industry, [...(groupsOf.get(g.industry) ?? []), g]);
  return {
    dataset: { ...dataset, groups, industries },
    byId: new Map(dataset.companies.map((c) => [c.id, c])),
    bySlug: new Map(dataset.companies.map((c) => [c.slug, c])),
    group: new Map(groups.map((g) => [g.id, g])),
    industry: new Map(industries.map((i) => [i.id, i])),
    groupsOf,
  };
}

export type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; index: Index };

async function getData<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error(`Could not load the data (${res.status}).`);
  return res.json() as Promise<T>;
}

export function useLoadDataset(): Load {
  const [state, setState] = useState<Load>({ status: "loading" });
  useEffect(() => {
    let live = true;
    const show = (dataset: Dataset) => live && setState({ status: "ready", index: buildIndex(dataset) });
    const descriptions = getData<Descriptions>("descriptions").catch(() => null);
    getData<Dataset>("companies")
      .then(async (dataset) => {
        show(dataset);
        const texts = await descriptions;
        if (texts) show({ ...dataset, companies: dataset.companies.map((c) => ({ ...c, description: texts[c.id] ?? "" })) });
      })
      .catch((err: Error) => live && setState({ status: "error", message: err.message }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

export const IndexContext = createContext<Index | null>(null);

export function useIndex(): Index {
  const index = useContext(IndexContext);
  if (!index) throw new Error("useIndex needs the data to be loaded");
  return index;
}

export function industryOf(index: Index, c: Company): Industry {
  return index.industry.get(index.group.get(c.group)?.industry ?? REVIEW_GROUP)!;
}
