import { describe, expect, test } from "vitest";
import { parseBatch, recentBatches } from "./batches.ts";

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

describe("recentBatches", () => {
  const slugs = ["summer-2027", "winter-2027", "fall-2026", "summer-2026", "spring-2026", "winter-2026", "fall-2025", "summer-2025", "spring-2025", "winter-2025", "fall-2024", "unspecified"];

  test("takes the last eight batches that have started, oldest first", () => {
    const got = recentBatches(slugs, new Date("2026-12-12"), 8).map((b) => b.code);
    expect(got).toEqual(["W25", "X25", "S25", "F25", "W26", "X26", "S26", "F26"]);
  });

  test("moves the window when a new batch starts", () => {
    const got = recentBatches(slugs, new Date("2027-01-02"), 8).map((b) => b.code);
    expect(got[0]).toBe("X25");
    expect(got.at(-1)).toBe("W27");
  });
});
