import { describe, expect, it } from "vitest";
import { EMPTY, SAVED_KEY, createSavedStore, isSaved, parseSaved, serialise, toggled, without } from "./saved";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("parseSaved", () => {
  it("returns nothing for missing, broken or old data", () => {
    expect(parseSaved(null)).toEqual(EMPTY);
    expect(parseSaved("{not json")).toEqual(EMPTY);
    expect(parseSaved(JSON.stringify({ v: 2, companies: [1] }))).toEqual(EMPTY);
    expect(parseSaved("[]")).toEqual(EMPTY);
  });

  it("keeps valid ids, drops bad ones and repeats", () => {
    const raw = JSON.stringify({ v: 1, companies: [3, 3, "4", -1, 1.5, 7], groups: ["rcm", "", 2], industries: "health" });
    expect(parseSaved(raw)).toEqual({ companies: [3, 7], groups: ["rcm"], industries: [] });
  });

  it("reads what serialise writes", () => {
    const saved = { companies: [5, 2], groups: ["dental"], industries: ["health"] };
    expect(parseSaved(serialise(saved))).toEqual(saved);
  });
});

describe("toggled", () => {
  it("puts a new item first and removes it on the second toggle", () => {
    const once = toggled(toggled(EMPTY, "companies", 1), "companies", 2);
    expect(once.companies).toEqual([2, 1]);
    expect(isSaved(once, "companies", 2)).toBe(true);
    expect(toggled(once, "companies", 2).companies).toEqual([1]);
  });

  it("does not change the input", () => {
    const before = { ...EMPTY, groups: ["rcm"] };
    toggled(before, "groups", "dental");
    expect(before.groups).toEqual(["rcm"]);
  });
});

describe("without", () => {
  it("removes only the listed ids", () => {
    const saved = { companies: [1, 2, 3], groups: ["a", "b"], industries: ["x"] };
    expect(without(saved, { companies: [2], groups: ["b"] })).toEqual({ companies: [1, 3], groups: ["a"], industries: ["x"] });
  });
});

describe("createSavedStore", () => {
  it("writes to storage and tells listeners", () => {
    const backend = memory();
    const store = createSavedStore(() => backend);
    let calls = 0;
    store.subscribe(() => calls++);
    store.set(toggled(store.get(), "groups", "rcm"));
    expect(calls).toBe(1);
    expect(parseSaved(backend.data.get(SAVED_KEY) ?? null).groups).toEqual(["rcm"]);
    expect(store.get().groups).toEqual(["rcm"]);
  });

  it("returns the same object until the stored text changes", () => {
    const backend = memory({ [SAVED_KEY]: serialise({ ...EMPTY, companies: [1] }) });
    const store = createSavedStore(() => backend);
    expect(store.get()).toBe(store.get());
    backend.setItem(SAVED_KEY, serialise({ ...EMPTY, companies: [2] }));
    expect(store.get().companies).toEqual([2]);
  });

  it("keeps working in memory when storage is full or blocked", () => {
    const store = createSavedStore(() => ({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    }));
    expect(store.get()).toEqual(EMPTY);
    store.set(toggled(store.get(), "companies", 9));
    expect(store.get().companies).toEqual([9]);
  });
});
