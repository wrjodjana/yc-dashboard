export type BatchCode = `${"W" | "X" | "S" | "F"}${number}`;

export type Form = "agent" | "copilot" | "infra" | "app" | "marketplace" | "hardware" | "bio" | "service";

export type Status = "Active" | "Inactive" | "Acquired" | "Public";

export type Company = {
  id: number;
  slug: string;
  name: string;
  oneLiner: string;
  description: string;
  batch: BatchCode;
  website: string | null;
  ycUrl: string;
  logo: string | null;
  teamSize: number | null;
  location: string;
  isHiring: boolean;
  status: Status;
  ycIndustry: string;
  tags: string[];
  group: string;
  form: Form;
  suggested: boolean;
  neighbours: number[];
};

export type Group = {
  id: string;
  industry: string;
  name: string;
  why: string;
};

export type Industry = {
  id: string;
  name: string;
};

export type Descriptions = Record<string, string>;

export type Dataset = {
  builtAt: string;
  batches: BatchCode[];
  upcoming: BatchCode | null;
  industries: Industry[];
  groups: Group[];
  companies: Company[];
};
