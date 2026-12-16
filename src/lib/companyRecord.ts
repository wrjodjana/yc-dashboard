import { FORM_LABEL, batchName } from "./labels";
import type { Company, Group } from "./types";

export function companyRecord(c: Company, group: Group | undefined, industry: string): string {
  const lines = [
    `<company name="${c.name}" slug="${c.slug}" batch="${batchName(c.batch)}">`,
    `One-liner: ${c.oneLiner}`,
    c.description && `Description: ${c.description}`,
    group && `Group: ${industry} / ${group.name} - ${group.why}`,
    `Form: ${FORM_LABEL[c.form]}`,
    `Team: ${c.teamSize ?? "unknown"}; location: ${c.location || "unknown"}; status: ${c.status}${c.isHiring ? ", hiring" : ""}`,
    c.tags.length > 0 && `Tags: ${c.tags.join(", ")}`,
    c.website && `Website: ${c.website}`,
    `YC profile: ${c.ycUrl}`,
    "</company>",
  ];
  return lines.filter(Boolean).join("\n");
}
