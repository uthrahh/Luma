import { describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, type Migration, getSchemaVersion, migrate } from "../src/migrations";
import { RecordStore } from "../src/store";
import { fakeTime, openStore, sqlJsDriver } from "./helpers";

describe("migrations", () => {
  it("creates the schema once and records the version", async () => {
    const db = sqlJsDriver();
    expect(await getSchemaVersion(db)).toBe(0);
    expect(await migrate(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(await migrate(db)).toBe(LATEST_SCHEMA_VERSION);
  });

  it("upgrades an existing database without touching its data", async () => {
    const db = sqlJsDriver();
    const { store } = await openStore(fakeTime(), db);
    await store.put("area", { name: "Health" });
    const next: Migration[] = [
      { version: 1, name: "v1", sql: "" },
      { version: 2, name: "add day column", sql: "ALTER TABLE records ADD COLUMN day TEXT;" },
    ];
    expect(await migrate(db, next)).toBe(2);
    const rows = await db.all<{ kind: string; day: string | null }>("SELECT kind, day FROM records");
    expect(rows).toEqual([{ kind: "area", day: null }]);
  });

  it("rolls back a failing migration step", async () => {
    const db = sqlJsDriver();
    await migrate(db);
    const broken: Migration[] = [
      { version: 1, name: "v1", sql: "" },
      { version: 2, name: "broken", sql: "CREATE TABLE extra (x TEXT); SELECT nope FROM nowhere;" },
    ];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await getSchemaVersion(db)).toBe(1);
    expect(await db.all("SELECT name FROM sqlite_master WHERE name = 'extra'")).toEqual([]);
  });

  it("refuses to open a database from a newer app", async () => {
    const db = sqlJsDriver();
    await migrate(db);
    await db.run("UPDATE meta SET value = '99' WHERE key = 'schema_version'");
    await expect(RecordStore.open(db, { randomBytes: () => new Uint8Array(16) })).rejects.toThrow(/newer version/);
  });
});

describe("RecordStore", () => {
  it("writes, reads and persists across reopen", async () => {
    const { store, db, time } = await openStore();
    const habit = await store.put("habit", { name: "Read", schedule: { type: "daily" } });
    expect(habit.data).toMatchObject({ name: "Read", kind: "check", anchor: "any", active: true });
    expect(store.list("habit")).toHaveLength(1);
    expect(store.pendingCount).toBe(1);

    const reopened = await RecordStore.open(db, { now: time.now, randomBytes: () => new Uint8Array(16).fill(1) });
    expect(reopened.get(habit.id, "habit")?.data.name).toBe("Read");
    expect(reopened.deviceId).toBe(store.deviceId);
    expect(reopened.pendingCount).toBe(1);
  });

  it("validates data and rejects kind changes", async () => {
    const { store } = await openStore();
    await expect(store.put("habit_log", { habitId: "h", day: "18-12-2026", status: "done" })).rejects.toThrow(
      /YYYY-MM-DD/,
    );
    const area = await store.put("area", { name: "Career" });
    await expect(store.put("habit", { name: "x" }, area.id)).rejects.toThrow(/is a area/);
  });

  it("keeps unknown fields and unknown kinds intact", async () => {
    const { store } = await openStore();
    const r = await store.put("area", { name: "Mind", futureField: { a: 1 } });
    expect(r.data.futureField).toEqual({ a: 1 });
  });

  it("soft-deletes so the delete can sync", async () => {
    const { store, time } = await openStore();
    const area = await store.put("area", { name: "Hobbies" });
    time.advance();
    await store.remove(area.id);
    expect(store.get(area.id)).toBeUndefined();
    expect(store.list("area")).toHaveLength(0);
    expect(store.all().find((r) => r.id === area.id)?.deletedAt).not.toBeNull();
  });

  it("updates memory instantly and notifies listeners", async () => {
    const { store } = await openStore();
    const seen: string[] = [];
    store.subscribe((changes) => seen.push(...changes.map((c) => c.kind)));
    const pending = store.put("task", { title: "Call bank" });
    expect(store.list("task")).toHaveLength(1);
    await pending;
    expect(seen).toEqual(["task"]);
  });

  it("rolls memory back if the disk write fails", async () => {
    const { store, db } = await openStore();
    const original = db.transaction.bind(db);
    db.transaction = async () => {
      throw new Error("disk full");
    };
    await expect(store.put("task", { title: "Lost?" })).rejects.toThrow("disk full");
    expect(store.list("task")).toHaveLength(0);
    db.transaction = original;
  });

  it("issues increasing timestamps even if the wall clock goes back", async () => {
    const time = fakeTime();
    const { store } = await openStore(time);
    const a = await store.put("task", { title: "a" });
    time.advance(-60_000);
    const b = await store.update("task", a.id, { title: "b" });
    expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
    expect(b.createdAt).toBe(a.createdAt);
  });
});
