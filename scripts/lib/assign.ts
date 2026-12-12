import type { Form } from "../../src/lib/types.ts";
import type { Assignments } from "./taxonomy.ts";
import { nearest, vote } from "./similarity.ts";

export const REVIEW_GROUP = "needs-review";
export const MIN_MATCH = 0.72;
const K = 7;

export type Placement = { group: string; form: Form; suggested: boolean; score: number };

export function place(ids: number[], vectors: Float32Array[], assignments: Assignments): Placement[] {
  const known = ids.map((id, i) => (assignments[id] ? i : -1)).filter((i) => i >= 0);
  return ids.map((id, i) => {
    const fixed = assignments[id];
    if (fixed) return { ...fixed, suggested: false, score: 1 };
    const near = nearest(vectors, i, K, known);
    const top = near[0]?.score ?? 0;
    const group = vote(near, (j) => assignments[ids[j]!]!.group);
    const form = vote(near, (j) => assignments[ids[j]!]!.form);
    if (!group || !form || top < MIN_MATCH) return { group: REVIEW_GROUP, form: form?.label ?? "app", suggested: true, score: top };
    return { group: group.label, form: form.label, suggested: true, score: top };
  });
}
