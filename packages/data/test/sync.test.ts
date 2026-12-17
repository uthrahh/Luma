import { habitLogId } from "@lifeos/domain";
import { describe, expect, it } from "vitest";
import { MemoryServer } from "../src/memory-server";
import { SyncEngine } from "../src/sync";
import { fakeTime, openStore } from "./helpers";

/** Two devices of one user sharing a server and a (controllable) wall clock. */
async function setup() {
  const time = fakeTime();
  const server = new MemoryServer(time.now);
  const phone = await openStore(time);
  const laptop = await openStore(time);
  const sync = {
    phone: new SyncEngine(phone.store, server.adapter(), { pageSize: 3, batchSize: 2 }),
    laptop: new SyncEngine(laptop.store, server.adapter(), { pageSize: 3, batchSize: 2 }),
  };
  return { time, server, phone: phone.store, laptop: laptop.store, sync };
}

describe("sync", () => {
  it("moves records between devices in pages and batches", async () => {
    const { phone, laptop, sync, time } = await setup();
    for (let i = 0; i < 7; i++) {
      await phone.put("task", { title: `Task ${i}` });
      time.advance();
    }
    const pushed = await sync.phone.sync();
    expect(pushed.pushed).toBe(7);
    expect(phone.pendingCount).toBe(0);

    const pulled = await sync.laptop.sync();
    expect(pulled.pulled).toBe(7);
    expect(
      laptop
        .list("task")
        .map((t) => t.data.title)
        .sort(),
    ).toEqual(
      phone
        .list("task")
        .map((t) => t.data.title)
        .sort(),
    );
  });

  it("resumes from the cursor instead of re-downloading", async () => {
    const { phone, sync } = await setup();
    await phone.put("task", { title: "one" });
    await sync.phone.sync();
    // The next pull sees our own row echoed back once (it confirms it's synced)…
    expect((await sync.phone.sync()).pulled).toBe(1);
    // …and after that there's nothing new.
    expect((await sync.phone.sync()).pulled).toBe(0);
  });

  it("keeps the later edit when both devices change the same record offline", async () => {
    const { phone, laptop, sync, time } = await setup();
    const habit = await phone.put("habit", { name: "Read" });
    await sync.phone.sync();
    await sync.laptop.sync();

    time.advance();
    await phone.update("habit", habit.id, { name: "Read 10 pages" });
    time.advance();
    await laptop.update("habit", habit.id, { name: "Read 15 pages" });

    await sync.phone.sync();
    await sync.laptop.sync();
    await sync.phone.sync();
    expect(phone.get(habit.id, "habit")?.data.name).toBe("Read 15 pages");
    expect(laptop.get(habit.id, "habit")?.data.name).toBe("Read 15 pages");
    // Habits aren't long text: no conflict copy.
    expect(phone.list("conflict_copy")).toHaveLength(0);
  });

  it("keeps the losing journal entry as a conflict copy (incoming wins on this device)", async () => {
    const { phone, laptop, sync, time } = await setup();
    const entry = await phone.put("journal_entry", { day: "2026-12-18", fields: { text: "draft" } });
    await sync.phone.sync();
    await sync.laptop.sync();

    time.advance();
    await phone.update("journal_entry", entry.id, { fields: { text: "written on the phone" } });
    time.advance();
    await laptop.update("journal_entry", entry.id, { fields: { text: "written on the laptop" } });
    await sync.laptop.sync(); // laptop's later version reaches the server first
    const report = await sync.phone.sync(); // phone pulls it while its own edit is unsent

    expect(report.conflicts).toBe(1);
    expect(phone.get(entry.id, "journal_entry")?.data.fields).toEqual({ text: "written on the laptop" });
    const copy = phone.list("conflict_copy")[0]!;
    expect(copy.data).toMatchObject({ recordId: entry.id, data: { fields: { text: "written on the phone" } } });

    await sync.laptop.sync();
    expect(laptop.list("conflict_copy")).toHaveLength(1);
  });

  it("keeps the overwritten journal entry as a conflict copy (server side)", async () => {
    const { phone, laptop, sync, time, server } = await setup();
    const entry = await phone.put("journal_entry", { day: "2026-12-18", fields: { text: "v0" } });
    await sync.phone.sync();
    await sync.laptop.sync();

    time.advance();
    await phone.update("journal_entry", entry.id, { fields: { text: "phone, earlier" } });
    await sync.phone.sync(); // server: phone version
    time.advance();
    await laptop.update("journal_entry", entry.id, { fields: { text: "laptop, later" } }); // based on v0
    await sync.laptop.sync(); // overwrites the phone version it never saw

    const copies = server.all().filter((r) => r.kind === "conflict_copy");
    expect(copies).toHaveLength(1);
    expect(copies[0]!.data).toMatchObject({ data: { fields: { text: "phone, earlier" } } });
    await sync.phone.sync();
    expect(phone.get(entry.id, "journal_entry")?.data.fields).toEqual({ text: "laptop, later" });
    expect(phone.list("conflict_copy")).toHaveLength(1);
  });

  it("merges the same habit ticked on both devices into one log", async () => {
    const { phone, laptop, sync, time } = await setup();
    const id = habitLogId("habit-1", "2026-12-18");
    await phone.put("habit_log", { habitId: "habit-1", day: "2026-12-18", status: "minimum" }, id);
    time.advance();
    await laptop.put("habit_log", { habitId: "habit-1", day: "2026-12-18", status: "done" }, id);
    await sync.phone.sync();
    await sync.laptop.sync();
    await sync.phone.sync();
    expect(phone.list("habit_log")).toHaveLength(1);
    expect(phone.get(id, "habit_log")?.data.status).toBe("done");
    expect(laptop.get(id, "habit_log")?.data.status).toBe("done");
  });

  it("counts water added on both devices (append-only entries)", async () => {
    const { phone, laptop, sync } = await setup();
    await phone.put("metric_entry", { metricId: "water", day: "2026-12-18", value: 250, at: 1 });
    await laptop.put("metric_entry", { metricId: "water", day: "2026-12-18", value: 500, at: 2 });
    await sync.phone.sync();
    await sync.laptop.sync();
    await sync.phone.sync();
    const total = (s: typeof phone) => s.list("metric_entry").reduce((sum, e) => sum + e.data.value, 0);
    expect(total(phone)).toBe(750);
    expect(total(laptop)).toBe(750);
  });

  it("propagates deletes, and a later edit beats an earlier delete", async () => {
    const { phone, laptop, sync, time } = await setup();
    const a = await phone.put("task", { title: "Delete me" });
    const b = await phone.put("task", { title: "Edit wins" });
    await sync.phone.sync();
    await sync.laptop.sync();

    time.advance();
    await laptop.remove(a.id);
    await laptop.remove(b.id);
    time.advance();
    await phone.update("task", b.id, { title: "Edit wins (later)" });
    await sync.laptop.sync();
    await sync.phone.sync();
    await sync.laptop.sync();

    expect(phone.get(a.id)).toBeUndefined();
    expect(laptop.get(a.id)).toBeUndefined();
    expect(laptop.get(b.id, "task")?.data.title).toBe("Edit wins (later)");
  });

  it("doesn't lose an edit made while a push is in flight", async () => {
    const { phone, server, time } = await setup();
    const task = await phone.put("task", { title: "v1" });
    const inner = server.adapter();
    let editDuringPush = true;
    const engine = new SyncEngine(phone, {
      pull: inner.pull,
      push: async (rows) => {
        if (editDuringPush) {
          editDuringPush = false;
          time.advance();
          await phone.update("task", task.id, { title: "v2" }); // lands after v1 was read for upload
        }
        return inner.push(rows);
      },
    });
    await engine.sync();
    expect(server.get(task.id)?.data.title).toBe("v1");
    expect(phone.isPending(task.id)).toBe(true); // v2 still queued, not wrongly marked as synced
    await engine.sync();
    expect(server.get(task.id)?.data.title).toBe("v2");
    expect(phone.pendingCount).toBe(0);
  });

  it("converges after a lot of random offline editing", async () => {
    const { phone, laptop, sync, time } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) ids.push((await phone.put("task", { title: `t${i}` })).id);
    await sync.phone.sync();
    await sync.laptop.sync();

    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let round = 0; round < 30; round++) {
      const device = rand() < 0.5 ? phone : laptop;
      const id = ids[Math.floor(rand() * ids.length)]!;
      time.advance(Math.floor(rand() * 5000) - 1000);
      if (rand() < 0.15) await device.remove(id);
      else if (device.get(id)) await device.update("task", id, { title: `r${round}` });
      if (rand() < 0.3) await (device === phone ? sync.phone : sync.laptop).sync();
    }
    await sync.phone.sync();
    await sync.laptop.sync();
    await sync.phone.sync();
    const snapshot = (s: typeof phone) =>
      s
        .all()
        .filter((r) => r.kind === "task")
        .map((r) => `${r.id}:${r.deletedAt === null ? r.data.title : "deleted"}:${r.updatedAt}`)
        .sort();
    expect(snapshot(phone)).toEqual(snapshot(laptop));
  });
});
