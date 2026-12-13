import { mkdir, writeFile } from "node:fs/promises";
import type { Company, Dataset } from "../src/lib/types.ts";
import { place, REVIEW_GROUP } from "./lib/assign.ts";
import { batchWindow } from "./lib/batches.ts";
import { embedAll } from "./lib/embed.ts";
import { fetchBatch, fetchBatchList } from "./lib/feed.ts";
import { embeddingText, normalise, type BaseCompany } from "./lib/normalise.ts";
import { nearest } from "./lib/similarity.ts";
import { loadTaxonomy } from "./lib/taxonomy.ts";

const BATCH_COUNT = 8;
const NEIGHBOURS = 8;
const OUT = "public/data";

async function main() {
  const { batches, upcoming } = batchWindow(await fetchBatchList(), new Date(), BATCH_COUNT);
  if (batches.length - (upcoming ? 1 : 0) < BATCH_COUNT) throw new Error(`expected ${BATCH_COUNT} started batches, found ${batches.length}`);

  const byId = new Map<number, BaseCompany>();
  for (const batch of batches) {
    for (const raw of await fetchBatch(batch)) byId.set(raw.id, normalise(raw, batch));
  }
  const base = [...byId.values()].sort((a, b) => a.id - b.id);
  if (base.length < 500) throw new Error(`feed returned only ${base.length} companies`);

  const vectors = await embedAll(base.map(embeddingText), ".cache");
  const { taxonomy, assignments } = await loadTaxonomy("data");
  const placements = place(base.map((c) => c.id), vectors, assignments);

  const companies: Company[] = base.map((c, i) => ({
    ...c,
    group: placements[i]!.group,
    form: placements[i]!.form,
    suggested: placements[i]!.suggested,
    neighbours: nearest(vectors, i, NEIGHBOURS).map((n) => base[n.index]!.id),
  }));

  const dataset: Dataset = {
    builtAt: new Date().toISOString(),
    batches: batches.map((b) => b.code),
    upcoming: upcoming?.code ?? null,
    industries: taxonomy.industries,
    groups: taxonomy.groups,
    companies,
  };

  const review = companies
    .map((c, i) => ({ id: c.id, name: c.name, batch: c.batch, oneLiner: c.oneLiner, group: c.group, form: c.form, candidates: placements[i]!.candidates }))
    .filter((r) => !assignments[r.id]);

  await mkdir(OUT, { recursive: true });
  await writeFile(`${OUT}/dataset.json`, JSON.stringify(dataset));
  await writeFile(`${OUT}/review.json`, JSON.stringify(review, null, 2));

  const inReview = companies.filter((c) => c.group === REVIEW_GROUP).length;
  const suggested = companies.filter((c) => c.suggested).length;
  console.log(`${companies.length} companies in ${batches.map((b) => b.code).join(" ")}; ${suggested} not yet in assignments.json; ${inReview} need review`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
