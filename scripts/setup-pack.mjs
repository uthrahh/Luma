#!/usr/bin/env node
/**
 * Packs seed/private/*.json into one personal-setup file you import once in
 * the app (Settings → Import). Output: lifeos-personal-setup.json in the repo
 * root, which is git-ignored. It is never bundled into the app or website.
 *
 * Usage: npm run setup:pack [-- --out <path>]
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "seed", "private");
const outArg = process.argv.indexOf("--out");
const out = outArg > -1 ? resolve(process.argv[outArg + 1]) : join(root, "lifeos-personal-setup.json");

if (!existsSync(dir)) {
  console.error(`No personal seed folder at ${dir}. Nothing to pack.`);
  process.exit(1);
}

const files = {};
for (const name of readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()) {
  files[name.replace(/\.json$/, "")] = JSON.parse(readFileSync(join(dir, name), "utf8"));
}

const pack = { format: "lifeos-setup", version: 1, createdAt: new Date().toISOString(), files };
writeFileSync(out, JSON.stringify(pack, null, 2) + "\n");
console.log(`Packed ${Object.keys(files).length} files → ${out}`);
console.log("Import it in LifeOS: Settings → Import → choose this file. Keep it private; don't commit or share it.");
