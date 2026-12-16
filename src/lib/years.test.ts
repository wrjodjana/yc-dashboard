import { describe, expect, test } from "vitest";
import type { BatchCode, Company } from "./types";
import { lastYears, periodsOf, pickSpan, readSpan, spanLabel, started, thisYear, trendOf, writeSpan, yearOf } from "./years";

const long: BatchCode[] = ["S05", "W06", "S06", "W07", "S07", "W08", "S08", "W09", "S09", "W10", "S10", "W11", "S11", "W12", "S12", "W13", "S13"];
const recent: BatchCode[] = ["W25", "X25", "S25", "F25", "W26", "X26", "S26", "F26", "W27"];

test("batch codes give their year", () => {
  expect(yearOf("S05")).toBe(2005);
  expect(yearOf("W27")).toBe(2027);
});

describe("a span in the URL", () => {
  test("round-trips", () => {
    for (const raw of ["2022-", "2015-2019", "2021"]) expect(writeSpan(readSpan(raw))).toBe(raw);
    expect(writeSpan(null)).toBe("");
  });

  test("is ignored when it makes no sense", () => {
    for (const raw of [null, "", "abc", "2019-2015", "20212022", "1999", "2021-22"]) expect(readSpan(raw)).toBeNull();
  });
});

describe("picking years", () => {
  const years = [2005, 2006, 2007, 2008];

  test("works in both directions and stays open at the newest year", () => {
    expect(pickSpan(2007, 2006, years)).toEqual({ from: 2006, to: 2007 });
    expect(pickSpan(2006, 2008, years)).toEqual({ from: 2006, to: null });
    expect(pickSpan(2008, 2008, years)).toEqual({ from: 2008, to: 2008 });
  });

  test("the full range is no filter", () => {
    expect(pickSpan(2005, 2008, years)).toBeNull();
  });
});

test("the last years count from the newest batch that has started, and keep the upcoming one", () => {
  const dataset = { batches: recent, upcoming: "W27" as const };
  expect(started(dataset)).not.toContain("W27");
  expect(thisYear(dataset)).toBe(2026);
  expect(lastYears(5, 2026)).toEqual({ from: 2022, to: null });
});

test("a span reads as plain words", () => {
  expect(spanLabel(null, 2026)).toBe("All years");
  expect(spanLabel({ from: 2017, to: null }, 2026)).toBe("Last 10 years");
  expect(spanLabel({ from: 2020, to: null }, 2026)).toBe("Since 2020");
  expect(spanLabel({ from: 2015, to: 2019 }, 2026)).toBe("2015 – 2019");
  expect(spanLabel({ from: 2021, to: 2021 }, 2026)).toBe("2021");
});

test("charts use batches for a short range and years for a long one", () => {
  expect(periodsOf(recent, "W27").map((p) => p.id)).toEqual(recent);
  const byYear = periodsOf(long, null);
  expect(byYear.map((p) => p.id)).toEqual(["2005", "2006", "2007", "2008", "2009", "2010", "2011", "2012", "2013"]);
  expect(byYear[1]!.batches).toEqual(["W06", "S06"]);
});

test("the trend compares the last four batches with the four before", () => {
  const of = (group: string, batch: BatchCode) => ({ group, batch }) as Company;
  const companies = [of("a", "F26"), of("a", "W26"), of("a", "W25"), of("b", "F25"), of("b", "S13")];
  const trend = trendOf(companies, [...long, ...recent.slice(0, 8)]);
  expect(trend.size).toBe(4);
  expect(trend.change.get("a")).toBe(1);
  expect(trend.change.get("b")).toBe(-1);
  expect(trendOf(companies, ["W26"]).size).toBe(0);
});
