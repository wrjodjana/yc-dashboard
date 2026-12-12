export function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

export type Scored = { index: number; score: number };

export function nearest(vectors: Float32Array[], query: number, k: number, among?: number[]): Scored[] {
  const pool = among ?? vectors.map((_, i) => i);
  return pool
    .filter((i) => i !== query)
    .map((index) => ({ index, score: dot(vectors[query]!, vectors[index]!) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, k);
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
