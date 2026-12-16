import type { Form } from "../../src/lib/types.ts";
import type { Assignments } from "./taxonomy.ts";
import { dot, nearest, vote } from "./similarity.ts";

export const REVIEW_GROUP = "needs-review";
export const MIN_MATCH = 0.69;
const FORM_NEIGHBOURS = 7;

export type Candidate = { group: string; score: number };
export type Placement = { group: string; form: Form; suggested: boolean; score: number; candidates: Candidate[] };

export function centroids(ids: number[], vectors: Float32Array[], assignments: Assignments): Map<string, Float32Array> {
  const sums = new Map<string, Float32Array>();
  ids.forEach((id, i) => {
    const a = assignments[id];
    if (!a) return;
    const sum = sums.get(a.group) ?? new Float32Array(vectors[i]!.length);
    vectors[i]!.forEach((x, k) => (sum[k]! += x));
    sums.set(a.group, sum);
  });
  for (const sum of sums.values()) {
    const norm = Math.hypot(...sum) || 1;
    sum.forEach((x, k) => (sum[k] = x / norm));
  }
  return sums;
}

export function place(ids: number[], vectors: Float32Array[], assignments: Assignments, isKnown: (index: number) => boolean = () => true): Placement[] {
  const known = ids.map((id, i) => (assignments[id] ? i : -1)).filter((i) => i >= 0);
  const groups = [...centroids(ids, vectors, assignments)].sort(([a], [b]) => a.localeCompare(b));
  return ids.map((id, i) => {
    const fixed = assignments[id];
    if (fixed) return { ...fixed, suggested: false, score: 1, candidates: [] };
    const candidates = groups
      .map(([group, c]) => ({ group, score: dot(vectors[i]!, c) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const form = vote(nearest(vectors, i, FORM_NEIGHBOURS, known), (j) => assignments[ids[j]!]!.form)?.label ?? "app";
    const best = candidates[0];
    const group = best && best.score >= MIN_MATCH && isKnown(i) ? best.group : REVIEW_GROUP;
    return { group, form, suggested: true, score: best?.score ?? 0, candidates };
  });
}
