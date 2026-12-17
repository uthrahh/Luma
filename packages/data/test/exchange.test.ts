import { describe, expect, it } from "vitest";
import { ImportError, exportAll, importAll, parseExport } from "../src/exchange";
import { fakeTime, openStore } from "./helpers";

describe("export / import", () => {
  it("round-trips every record, deleted ones included", async () => {
    const source = await openStore();
    const area = await source.store.put("area", { name: "Health", private: true });
    await source.store.put("habit", { name: "Walk", areaId: area.id, schedule: { type: "weekdays", days: [1, 3, 5] } });
    const gone = await source.store.put("task", { title: "old" });
    source.time.advance();
    await source.store.remove(gone.id);
    await source.store.put("someFutureKind" as "task", { anything: true } as never);

    const file = JSON.parse(JSON.stringify(exportAll(source.store)));
    const target = await openStore(fakeTime(1));
    const report = await importAll(target.store, file);

    expect(report).toMatchObject({ total: 4, applied: 4 });
    const strip = (s: typeof source.store) =>
      s
        .all()
        .map(({ baseUpdatedAt: _b, ...r }) => r)
        .sort((a, b) => a.id.localeCompare(b.id));
    expect(strip(target.store)).toEqual(strip(source.store));
    // Imported rows are queued so they reach the server.
    expect(target.store.pendingCount).toBe(4);
  });

  it("is idempotent and never overwrites newer local edits", async () => {
    const source = await openStore();
    const task = await source.store.put("task", { title: "from file" });
    const file = exportAll(source.store);

    const target = await openStore(source.time);
    await importAll(target.store, file);
    source.time.advance();
    await target.store.update("task", task.id, { title: "edited after import" });

    const again = await importAll(target.store, file);
    expect(again.applied).toBe(0);
    expect(target.store.get(task.id, "task")?.data.title).toBe("edited after import");
  });

  it("rejects files that aren't exports, or contain invalid records, without writing", async () => {
    const target = await openStore();
    expect(() => parseExport({ hello: "world" })).toThrow(ImportError);

    const source = await openStore();
    await source.store.put("task", { title: "ok" });
    const file = exportAll(source.store);
    file.records.push({
      ...file.records[0]!,
      id: "bad",
      kind: "habit_log",
      data: { habitId: "h", day: "nope", status: "done" },
    });
    await expect(importAll(target.store, file)).rejects.toThrow(/invalid/);
    expect(target.store.all()).toHaveLength(0);
  });

  it("refuses exports from a newer schema", async () => {
    const source = await openStore();
    const file = { ...exportAll(source.store), schemaVersion: 999 };
    expect(() => parseExport(file)).toThrow(/newer version/);
  });
});
