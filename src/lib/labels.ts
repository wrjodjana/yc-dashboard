import type { BatchCode, Form } from "./types";

export const FORM_LABEL: Record<Form, string> = {
  agent: "Agent",
  copilot: "Copilot",
  infra: "Infra / API",
  app: "Software",
  marketplace: "Marketplace",
  hardware: "Physical product",
  bio: "Bio",
  service: "Service",
};

export const FORM_HINT: Record<Form, string> = {
  agent: "Autonomous AI that does the work end to end",
  copilot: "AI that helps a person who still does the work",
  infra: "APIs, models, data and infrastructure for builders",
  app: "Software products and platforms",
  marketplace: "Two-sided marketplaces and exchanges",
  hardware: "Robots, devices, chips, energy, food and consumer goods",
  bio: "Drugs, diagnostics and wet-lab science",
  service: "Firms that sell the outcome, such as clinics, lenders and schools",
};

export const FORMS = Object.keys(FORM_LABEL) as Form[];

const SEASON: Record<string, string> = { W: "Winter", X: "Spring", S: "Summer", F: "Fall" };

export function batchName(code: BatchCode): string {
  return `${SEASON[code[0]!]} 20${code.slice(1)}`;
}

export function batchTitle(code: BatchCode, upcoming: BatchCode | null): string {
  return code === upcoming ? `${batchName(code)}: starts soon, YC is still adding companies` : batchName(code);
}

export const number = new Intl.NumberFormat("en-US");
