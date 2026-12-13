import { describe, expect, it } from "vitest";
import { Taxonomy } from "./taxonomy.ts";

const group = { id: "rcm", industry: "health", name: "Billing", why: "Same buyer" };

describe("Taxonomy", () => {
  it("accepts a valid taxonomy", () => {
    expect(Taxonomy.safeParse({ industries: [{ id: "health", name: "Health" }], groups: [group] }).success).toBe(true);
  });

  it("rejects an industry id that is a page of the app", () => {
    const result = Taxonomy.safeParse({ industries: [{ id: "saved", name: "Saved" }], groups: [{ ...group, industry: "saved" }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain("saved");
  });
});
