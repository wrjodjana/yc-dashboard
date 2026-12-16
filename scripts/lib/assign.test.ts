import { expect, test } from "vitest";
import { place, REVIEW_GROUP } from "./assign.ts";

const v = (...xs: number[]) => {
  const norm = Math.hypot(...xs);
  return Float32Array.from(xs.map((x) => x / norm));
};

test("committed assignments always win", () => {
  const got = place([1, 2], [v(1, 0), v(0, 1)], { "1": { group: "a", form: "agent" }, "2": { group: "b", form: "infra" } });
  expect(got.map((p) => [p.group, p.suggested])).toEqual([["a", false], ["b", false]]);
});

test("new companies join the group whose average they are closest to", () => {
  const got = place([1, 2, 3, 4], [v(1, 0), v(0.9, 0.1), v(0, 1), v(0.97, 0.03)], {
    "1": { group: "a", form: "agent" },
    "2": { group: "a", form: "agent" },
    "3": { group: "b", form: "infra" },
  });
  expect(got[3]).toMatchObject({ group: "a", form: "agent", suggested: true });
  expect(got[3]!.candidates.map((c) => c.group)).toEqual(["a", "b"]);
});

test("a weak match goes to review instead of a group", () => {
  const got = place([1, 2], [v(1, 0), v(0, 1)], { "1": { group: "a", form: "agent" } });
  expect(got[1]).toMatchObject({ group: REVIEW_GROUP, suggested: true });
  expect(got[1]!.candidates).toEqual([{ group: "a", score: expect.closeTo(0, 5) }]);
});

test("a company that does not say what it does goes to review, even when its name is close", () => {
  const got = place([1, 2], [v(1, 0), v(1, 0)], { "1": { group: "a", form: "agent" } }, (i) => i !== 1);
  expect(got[1]!.group).toBe(REVIEW_GROUP);
});
