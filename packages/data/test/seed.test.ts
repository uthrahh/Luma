import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seedId } from "@lifeos/domain";
import { describe, expect, it } from "vitest";
import { buildSeed, type SeedFiles } from "../src/seed";
import { SEED_LAYER_TIMESTAMP } from "../src/store";
import { MemoryServer } from "../src/memory-server";
import { SyncEngine } from "../src/sync";
import { fakeTime, openStore } from "./helpers";

const SEED_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../seed");

function loadDir(dir: string): SeedFiles {
  const files: SeedFiles = {};
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    files[name.replace(/\.json$/, "")] = JSON.parse(readFileSync(join(dir, name), "utf8"));
  }
  return files;
}

const starter = loadDir(SEED_DIR);
const privateDir = join(SEED_DIR, "private");
const personal = existsSync(privateDir) ? loadDir(privateDir) : null;

/** A small personal pack exercising every reference type, so CI (which has no private files) still covers them. */
const fixture: SeedFiles = {
  habits: {
    metrics: [{ key: "water", name: "Water", unit: "ml", dailyTarget: 2000, aggregation: "sum", area: "health" }],
    habits: [
      {
        key: "walk",
        name: "Walk",
        area: "health",
        section: "physical",
        node: "fit",
        schedule: { type: "daily" },
        anchor: "morning",
      },
      { key: "drink", name: "Drink water", area: "health", autoFrom: { metric: "water", rule: "target_met" } },
    ],
    routines: [{ key: "am", name: "Morning", habits: ["walk", "drink"] }],
    reminders: [{ key: "r1", target: { habit: "walk" }, times: ["07:00"], enabled: false }],
    reminderPolicy: { maxPerDay: 6 },
  },
  goals: {
    nodes: [
      { key: "vision", type: "vision", title: "Vision", area: null },
      { key: "fit", parent: "vision", type: "long_term", title: "Get fit", area: "health", links: ["library:reads"] },
    ],
  },
  problem_tree: {
    tree: [{ title: "Health", area: "health", children: [{ title: "Tired" }, { title: "Tired" }] }],
  },
  books: { collection: "books", genres: [{ genre: "Classics", titles: ["Emma", "Persuasion"] }] },
  overrides: {
    finance: { buckets: [{ key: "housing", applicable: false, rerouteTo: "investing" }] },
    widget_pages: { pages: [{ key: "habit-grid", config: { habits: ["walk"] } }] },
    playbook: { cards: [{ key: "my-card", title: "Mine", triggers: ["planning"], body: "..." }] },
  },
};

describe("starter kit", () => {
  const result = buildSeed(starter);

  it("has no broken references", () => {
    expect(result.errors).toEqual([]);
  });

  it("turns every list into records with deterministic ids", () => {
    const count = (kind: string) => result.records.filter((r) => r.kind === kind).length;
    expect(count("area")).toBe(9);
    expect(count("section")).toBe(8);
    expect(count("quote")).toBe(32);
    expect(count("playbook_card")).toBe(32);
    expect(count("journal_template")).toBe(7);
    expect(count("budget_bucket")).toBe(10);
    expect(count("widget_page")).toBe(7);
    expect(result.records.find((r) => r.kind === "area" && r.data.key === "health")?.id).toBe(seedId("area", "health"));
    const section = result.records.find((r) => r.kind === "section" && r.data.key === "physical")!;
    expect(section.data.areaId).toBe(seedId("area", "health"));
    expect(section.data).not.toHaveProperty("area");
  });

  it("contains no personal kinds (habits, goals, problems, trackers, planning)", () => {
    const personalKinds = new Set([
      "habit",
      "goal_node",
      "problem_node",
      "metric",
      "routine",
      "program",
      "planning_board",
    ]);
    expect(result.records.filter((r) => personalKinds.has(r.kind))).toEqual([]);
    expect(result.records.filter((r) => r.kind === "library_item")).toEqual([]);
  });

  it("budget buckets add up to 100 %", () => {
    const total = result.records
      .filter((r) => r.kind === "budget_bucket")
      .reduce((s, r) => s + Number(r.data.percent), 0);
    expect(total).toBe(100);
  });

  it("loads into a store idempotently", async () => {
    const { store } = await openStore();
    const first = await store.applySeed(result.records, "starter");
    expect(first.inserted).toBe(result.records.length);
    const again = await store.applySeed(result.records, "starter");
    expect(again.inserted).toBe(0);
    expect(store.list("area")).toHaveLength(9);
  });
});

describe("personal setup (fixture)", () => {
  const result = buildSeed(fixture, [starter]);

  it("resolves references into the starter kit and itself", () => {
    expect(result.errors).toEqual([]);
    const walk = result.records.find((r) => r.kind === "habit" && r.data.key === "walk")!;
    expect(walk.data).toMatchObject({
      areaId: seedId("area", "health"),
      sectionId: seedId("section", "physical"),
      nodeId: seedId("goal_node", "fit"),
    });
    const routine = result.records.find((r) => r.kind === "routine")!;
    expect(routine.data.habitIds).toEqual([seedId("habit", "walk"), seedId("habit", "drink")]);
    const drink = result.records.find((r) => r.data.key === "drink")!;
    expect((drink.data.autoFrom as Record<string, unknown>).metricId).toBe(seedId("metric", "water"));
    expect(result.records.find((r) => r.data.key === "vision")!.data.parentId).toBeNull();
  });

  it("flattens the problem tree with unique path keys", () => {
    const problems = result.records.filter((r) => r.kind === "problem_node");
    expect(problems.map((p) => p.data.key)).toEqual(["health", "health/tired", "health/tired-2"]);
    expect(problems[1]!.data.parentId).toBe(seedId("problem_node", "health"));
  });

  it("imports books as backlog library items tagged by genre", () => {
    const books = result.records.filter((r) => r.kind === "library_item" && r.data.type === "book");
    expect(books.map((b) => b.data.title)).toEqual(["Emma", "Persuasion"]);
    expect(books[0]!.data).toMatchObject({
      status: "backlog",
      tags: ["Classics"],
      collectionId: seedId("library_collection", "books"),
    });
  });

  it("applies overrides on top of starter items", () => {
    const housing = result.records.find((r) => r.kind === "budget_bucket" && r.data.key === "housing")!;
    expect(housing.id).toBe(seedId("budget_bucket", "housing"));
    expect(housing.data).toMatchObject({
      name: "Housing",
      percent: 20,
      applicable: false,
      rerouteToId: seedId("budget_bucket", "investing"),
    });
    const grid = result.records.find((r) => r.kind === "widget_page" && r.data.key === "habit-grid")!;
    expect(grid.data.config).toMatchObject({ days: 14, habitIds: [seedId("habit", "walk")] });
    expect(result.records.some((r) => r.kind === "playbook_card" && r.data.key === "my-card")).toBe(true);
  });

  it("reports broken references", () => {
    const bad = buildSeed({ habits: { habits: [{ key: "x", name: "X", area: "nowhere" }] } }, [starter]);
    expect(bad.errors).toEqual(['habits.habits.x.area: unknown area "nowhere"']);
  });

  it("replaces pristine starter rows but never a user's edit, on every device", async () => {
    const time = fakeTime();
    const server = new MemoryServer(time.now);
    const laptop = await openStore(time);
    const phone = await openStore(time);
    const starterRecords = buildSeed(starter).records;
    await laptop.store.applySeed(starterRecords, "starter");
    await phone.store.applySeed(starterRecords, "starter");

    const housingId = seedId("budget_bucket", "housing");
    const mantra = phone.store.list("quote")[0]!;
    await phone.store.update("quote", mantra.id, { text: "My own words" });

    await laptop.store.applySeed(result.records, "personal");
    expect(laptop.store.get(housingId)?.data.applicable).toBe(false);
    expect(laptop.store.get(housingId)?.updatedAt).toBe(SEED_LAYER_TIMESTAMP.personal);

    const syncLaptop = new SyncEngine(laptop.store, server.adapter());
    const syncPhone = new SyncEngine(phone.store, server.adapter());
    await syncLaptop.sync();
    await syncPhone.sync();
    await syncLaptop.sync();

    // The personal setup imported on the laptop reaches the phone…
    expect(phone.store.get(housingId)?.data.applicable).toBe(false);
    expect(phone.store.list("habit")).toHaveLength(2);
    // …and the phone's edit of a starter quote beats the pristine seed on the laptop.
    expect(laptop.store.get(mantra.id, "quote")?.data.text).toBe("My own words");
  });
});

describe.runIf(personal)("personal setup (real files)", () => {
  it("has no broken references and loads completely", async () => {
    const result = buildSeed(personal!, [starter]);
    expect(result.errors).toEqual([]);
    const count = (kind: string) => result.records.filter((r) => r.kind === kind).length;
    expect(count("habit")).toBeGreaterThan(20);
    expect(count("goal_node")).toBeGreaterThan(80);
    expect(count("problem_node")).toBeGreaterThan(200);
    expect(result.records.filter((r) => r.kind === "library_item" && r.data.type === "book").length).toBe(109);
    const { store } = await openStore();
    await store.applySeed(buildSeed(starter).records, "starter");
    await store.applySeed(result.records, "personal");
    expect(store.list("habit").length).toBe(count("habit"));
  });
});
