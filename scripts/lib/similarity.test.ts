import { expect, test } from "vitest";
import { nearest, vote } from "./similarity.ts";

const v = (...xs: number[]) => {
  const norm = Math.hypot(...xs);
  return Float32Array.from(xs.map((x) => x / norm));
};

const vectors = [v(1, 0), v(0.9, 0.1), v(0.8, 0.3), v(0, 1), v(0.1, 0.9)];

test("nearest ranks by cosine and skips the query itself", () => {
  expect(nearest(vectors, 0, 2).map((n) => n.index)).toEqual([1, 2]);
  expect(nearest(vectors, 3, 1).map((n) => n.index)).toEqual([4]);
});

test("nearest can search a subset", () => {
  expect(nearest(vectors, 0, 5, [3, 4]).map((n) => n.index)).toEqual([4, 3]);
});

test("vote picks the label with the most similarity weight", () => {
  const labels = ["a", "a", "b", "c", "c"] as const;
  expect(vote(nearest(vectors, 2, 3), (i) => labels[i]!)?.label).toBe("a");
  expect(vote([], (i) => labels[i]!)).toBeNull();
});
