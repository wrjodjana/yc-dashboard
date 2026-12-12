import { createContext, useContext, useEffect, useState } from "react";
import type { Company, Dataset, Group, Industry } from "./types";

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
    { id: REVIEW_GROUP, industry: REVIEW_GROUP, name: "Needs review", why: "New companies that do not match any group well yet. They join a group in the next taxonomy update." },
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

export function useLoadDataset(): Load {
  const [state, setState] = useState<Load>({ status: "loading" });
  useEffect(() => {
    let live = true;
    fetch(`${import.meta.env.BASE_URL}data/dataset.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load the data (${res.status}).`);
        return res.json() as Promise<Dataset>;
      })
      .then((dataset) => live && setState({ status: "ready", index: buildIndex(dataset) }))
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
