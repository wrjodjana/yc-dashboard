import { readFile } from "node:fs/promises";
import { z } from "zod";

export const FORMS = ["agent", "copilot", "infra", "app", "marketplace", "hardware", "bio", "service"] as const;

export const RESERVED = new Set(["ask", "compare", "saved", "shared"]);

const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const Taxonomy = z
  .object({
    industries: z.array(z.object({ id: Id, name: z.string().min(1) })),
    groups: z.array(z.object({ id: Id, industry: Id, name: z.string().min(1), why: z.string().min(1) })),
  })
  .superRefine((t, ctx) => {
    const industries = new Set(t.industries.map((i) => i.id));
    const seen = new Set<string>();
    for (const i of t.industries) if (RESERVED.has(i.id)) ctx.addIssue({ code: "custom", message: `industry id ${i.id} is a page of the app` });
    for (const g of t.groups) {
      if (!industries.has(g.industry)) ctx.addIssue({ code: "custom", message: `group ${g.id} has unknown industry ${g.industry}` });
      if (seen.has(g.id)) ctx.addIssue({ code: "custom", message: `group ${g.id} is listed twice` });
      seen.add(g.id);
    }
  });

export type Taxonomy = z.infer<typeof Taxonomy>;

export const Assignments = z.record(z.string().regex(/^\d+$/), z.object({ group: Id, form: z.enum(FORMS) }));

export type Assignments = z.infer<typeof Assignments>;

export async function loadTaxonomy(dir: string): Promise<{ taxonomy: Taxonomy; assignments: Assignments }> {
  const taxonomy = Taxonomy.parse(JSON.parse(await readFile(`${dir}/taxonomy.json`, "utf8")));
  const assignments = Assignments.parse(JSON.parse(await readFile(`${dir}/assignments.json`, "utf8")));
  const groups = new Set(taxonomy.groups.map((g) => g.id));
  for (const [id, a] of Object.entries(assignments)) {
    if (!groups.has(a.group)) throw new Error(`company ${id} is assigned to unknown group ${a.group}`);
  }
  return { taxonomy, assignments };
}
