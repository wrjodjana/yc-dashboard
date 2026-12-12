import { readFile, writeFile } from "node:fs/promises";
import { REVIEW_GROUP } from "./lib/assign.ts";
import { Assignments, FORMS } from "./lib/taxonomy.ts";
import { z } from "zod";

const Review = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    batch: z.string(),
    oneLiner: z.string(),
    group: z.string(),
    form: z.enum(FORMS),
    candidates: z.array(z.object({ group: z.string(), score: z.number() })),
  }),
);

async function main() {
  const review = Review.parse(JSON.parse(await readFile("public/data/review.json", "utf8")));
  const assignments = Assignments.parse(JSON.parse(await readFile("data/assignments.json", "utf8")));
  const placed = review.filter((r) => r.group !== REVIEW_GROUP);
  const unplaced = review.filter((r) => r.group === REVIEW_GROUP);

  for (const r of placed) assignments[String(r.id)] = { group: r.group, form: r.form };
  const sorted = Object.fromEntries(Object.entries(assignments).sort(([a], [b]) => Number(a) - Number(b)));
  await writeFile("data/assignments.json", `${JSON.stringify(sorted, null, 1)}\n`);

  const others = (r: z.infer<typeof Review>[number]) =>
    r.candidates
      .filter((c) => c.group !== r.group)
      .map((c) => `\`${c.group}\` ${c.score.toFixed(2)}`)
      .join(", ");
  const row = (r: z.infer<typeof Review>[number]) => `| ${r.name} | ${r.batch} | ${r.oneLiner.replace(/\|/g, "/")} | \`${r.group}\` | ${r.form} | ${others(r)} |`;
  const body = [
    `${placed.length} new companies join the group they are most similar to. The best match is right about half the time and in the top three about 80% of the time, so check each row and move any that sit in the wrong group.`,
    "",
    "| Company | Batch | What they build | Group | Form | Other close groups |",
    "|---|---|---|---|---|---|",
    ...placed.map(row),
    "",
    unplaced.length
      ? `${unplaced.length} companies match no group well. They stay in "Needs review" until a group is added to data/taxonomy.json:\n\n| Company | Batch | What they build | Group | Form | Closest groups |\n|---|---|---|---|---|---|\n${unplaced.map(row).join("\n")}`
      : "Every new company matched a group.",
  ].join("\n");
  await writeFile("taxonomy-pr.md", `${body}\n`);
  console.log(`${placed.length} placed, ${unplaced.length} need a new group`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
