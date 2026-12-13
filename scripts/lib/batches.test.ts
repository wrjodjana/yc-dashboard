import { describe, expect, test } from "vitest";
import { batchWindow, parseBatch } from "./batches.ts";

describe("parseBatch", () => {
  test("maps the four seasons to YC codes", () => {
    expect(parseBatch("winter-2025")?.code).toBe("W25");
    expect(parseBatch("spring-2025")?.code).toBe("X25");
    expect(parseBatch("summer-2026")?.code).toBe("S26");
    expect(parseBatch("fall-2026")?.code).toBe("F26");
  });

  test("ignores names that are not batches", () => {
    expect(parseBatch("unspecified")).toBeNull();
    expect(parseBatch("ik12")).toBeNull();
  });
});

describe("batchWindow", () => {
  const counts: Record<string, number> = { "summer-2027": 1, "winter-2027": 29 };
  const slugs = ["summer-2027", "winter-2027", "fall-2026", "summer-2026", "spring-2026", "winter-2026", "fall-2025", "summer-2025", "spring-2025", "winter-2025", "fall-2024", "unspecified"];
  const feed = slugs.map((slug) => ({ slug, count: counts[slug] ?? 150 }));
  const codes = (w: { batches: { code: string }[] }) => w.batches.map((b) => b.code);

  test("takes the last eight started batches and the next one, oldest first", () => {
    const w = batchWindow(feed, new Date("2026-12-12"), 8);
    expect(codes(w)).toEqual(["W25", "X25", "S25", "F25", "W26", "X26", "S26", "F26", "W27"]);
    expect(w.upcoming?.code).toBe("W27");
  });

  test("leaves out the next batch while YC lists no companies for it", () => {
    const w = batchWindow(feed.map((f) => (f.slug === "winter-2027" ? { ...f, count: 0 } : f)), new Date("2026-12-12"), 8);
    expect(codes(w).at(-1)).toBe("F26");
    expect(w.upcoming).toBeNull();
  });

  test("moves the window when a new batch starts and skips a later batch that is not next", () => {
    const w = batchWindow(feed, new Date("2027-01-02"), 8);
    expect(codes(w)[0]).toBe("X25");
    expect(codes(w).at(-1)).toBe("W27");
    expect(w.upcoming).toBeNull();
  });
});
