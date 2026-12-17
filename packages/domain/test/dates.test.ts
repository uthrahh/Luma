import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetweenInclusive,
  dayToNumber,
  eachDay,
  isDay,
  isoWeekday,
  localDay,
  numberToDay,
  weekStart,
} from "../src/dates";

describe("dates", () => {
  it("validates day strings", () => {
    expect(isDay("2026-12-18")).toBe(true);
    expect(isDay("2026-1-18")).toBe(false);
    expect(isDay(20261218)).toBe(false);
    expect(() => dayToNumber("nope")).toThrow();
  });

  it("round-trips day numbers", () => {
    expect(numberToDay(dayToNumber("2026-12-18"))).toBe("2026-12-18");
  });

  it("adds days across month, year and leap boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("uses ISO weekdays (Mon = 1, Sun = 7)", () => {
    expect(isoWeekday("2026-12-14")).toBe(1); // Monday
    expect(isoWeekday("2026-12-18")).toBe(5); // Friday
    expect(isoWeekday("2026-12-20")).toBe(7); // Sunday
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
  });

  it("counts inclusive ranges", () => {
    expect(daysBetweenInclusive("2026-12-01", "2026-12-07")).toBe(7);
    expect(daysBetweenInclusive("2026-12-07", "2026-12-01")).toBe(0);
    expect(eachDay("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("finds the local day in a time zone", () => {
    // 2026-12-18 20:00 UTC is already 19 Dec 01:30 in Kolkata.
    const instant = Date.UTC(2026, 11, 18, 20, 0);
    expect(localDay(instant, "Asia/Kolkata")).toBe("2026-12-19");
    expect(localDay(instant, "UTC")).toBe("2026-12-18");
  });
});
