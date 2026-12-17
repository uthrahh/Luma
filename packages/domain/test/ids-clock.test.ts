import { describe, expect, it } from "vitest";
import { createClock, isNewer } from "../src/clock";
import { dayPlanId, habitLogId, seedId, uuidv4, uuidv5 } from "../src/ids";

describe("uuidv5", () => {
  it("matches the RFC 4122 test vector", () => {
    // Python: uuid.uuid5(uuid.NAMESPACE_DNS, "python.org")
    expect(uuidv5("python.org", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe("886313e1-3b8a-5372-9b90-0c9aee199e5d");
  });

  it("is deterministic and versioned", () => {
    const a = seedId("habit", "read");
    expect(a).toBe(seedId("habit", "read"));
    expect(a).not.toBe(seedId("habit", "guitar"));
    expect(a[14]).toBe("5");
    expect(["8", "9", "a", "b"]).toContain(a[19]);
  });

  it("gives one habit log per habit per day", () => {
    expect(habitLogId("h1", "2026-12-18")).toBe(habitLogId("h1", "2026-12-18"));
    expect(habitLogId("h1", "2026-12-18")).not.toBe(habitLogId("h1", "2026-12-19"));
    expect(dayPlanId("2026-12-18")).not.toBe(habitLogId("h1", "2026-12-18"));
  });
});

describe("uuidv4", () => {
  it("sets version and variant bits", () => {
    const id = uuidv4(() => new Uint8Array(16).fill(0xff));
    expect(id).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });
});

describe("hybrid logical clock", () => {
  it("never goes backwards, even if the wall clock does", () => {
    let wall = 1000;
    const clock = createClock(() => wall);
    expect(clock.next()).toBe(1000);
    wall = 900;
    expect(clock.next()).toBe(1001);
    expect(clock.next()).toBe(1002);
  });

  it("moves past timestamps observed from other devices", () => {
    const clock = createClock(() => 1000);
    clock.observe(5000);
    expect(clock.next()).toBe(5001);
  });

  it("orders versions by updatedAt, then deviceId", () => {
    expect(isNewer({ updatedAt: 2, deviceId: "a" }, { updatedAt: 1, deviceId: "z" })).toBe(true);
    expect(isNewer({ updatedAt: 1, deviceId: "b" }, { updatedAt: 1, deviceId: "a" })).toBe(true);
    expect(isNewer({ updatedAt: 1, deviceId: "a" }, { updatedAt: 1, deviceId: "a" })).toBe(false);
  });
});
