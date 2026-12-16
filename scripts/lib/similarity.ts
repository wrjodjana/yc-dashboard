export function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

export type Scored = { index: number; score: number };

export function nearest(vectors: Float32Array[], query: number, k: number, among?: number[]): Scored[] {
  const best: Scored[] = [];
  const size = among?.length ?? vectors.length;
  for (let n = 0; n < size; n++) {
    const index = among ? among[n]! : n;
    if (index === query) continue;
    const score = dot(vectors[query]!, vectors[index]!);
    if (best.length === k && score <= best[k - 1]!.score) continue;
    let at = best.length;
    while (at > 0 && best[at - 1]!.score < score) at--;
    best.splice(at, 0, { index, score });
    if (best.length > k) best.pop();
  }
  return best;
}

export function vote<T extends string>(neighbours: Scored[], labelOf: (index: number) => T): { label: T; score: number } | null {
  const totals = new Map<T, number>();
  for (const n of neighbours) {
    const label = labelOf(n.index);
    totals.set(label, (totals.get(label) ?? 0) + n.score);
  }
  let best: { label: T; score: number } | null = null;
  for (const [label, score] of totals) {
    if (!best || score > best.score || (score === best.score && label < best.label)) best = { label, score };
  }
  return best;
}
