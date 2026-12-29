// Give someone in a world a Knife from a file, without anything of it being
// shown: not here, not in the app.
//
//   npm run knife -- "World name" path/to/knife.json     sets it (replacing the one that person had)
//   npm run knife -- "World name" --count                how each Knife stands, in numbers only
//   npm run knife -- "World name" --remove "Person"      takes that person's Knife away
//
// The file is one JSON object: "person" (a name in that world) and the rest as
// KnifeInput in src/server/rules/knife.ts: nature, secret, skill, phases,
// crackAt, steps, gap. Nothing in the file is ever printed. Keep such a file
// out of any place other people can read, and out of this repository.
//
// It is safe to run while the app is open: the next reply reads what was set.

import "../quiet.ts";

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { KnifeInput } from "../rules/knife.ts";

const { Worlds } = await import("../db/worlds.ts");
const { UserError } = await import("../errors.ts");
const { countKnives, removeKnife, setKnife } = await import("../rules/knife.ts");

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..", "..");
const dataDir = resolve(process.env.CERBERUS_DATA ?? join(root, "data"));
const [worldName, ...rest] = process.argv.slice(2);

function stop(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

if (!worldName) stop('Say which world, then the file: npm run knife -- "World name" path/to/knife.json');
if (!existsSync(join(dataDir, "graph")) && !existsSync(join(dataDir, "worlds"))) stop(`There are no worlds in ${dataDir} yet.`);

const worlds = new Worlds(join(dataDir, "graph"), join(dataDir, "worlds"));
const summary = worlds.summaries().find((w) => w.id === worldName || w.name.toLowerCase() === worldName.toLowerCase());
const world = summary ? worlds.get(summary.id) : undefined;
if (!world) {
  worlds.closeAll();
  stop(`There is no world called "${worldName}". The worlds here are: ${worlds.summaries().map((w) => w.name).join(", ") || "none"}.`);
}

function count(): void {
  const knives = countKnives(world!);
  if (knives.length === 0) {
    console.log("\n  No Knife is set in this world.\n");
    return;
  }
  console.log("");
  for (const k of knives) {
    const phases = k.phases > 0 ? `phase ${k.phase} of ${k.phases}` : "no phases of its own";
    console.log(`  ${k.person}: ${k.taken} of ${k.steps} steps taken, ${k.found} found, the truth is ${k.out ? "out" : "not out"}, ${phases}.`);
  }
  console.log("");
}

try {
  if (rest[0] === "--count") {
    count();
  } else if (rest[0] === "--remove") {
    const person = world.listPeople().find((p) => p.name.toLowerCase() === (rest[1] ?? "").toLowerCase());
    if (!person) stop(`There is nobody called "${rest[1] ?? ""}" in this world.`);
    console.log(removeKnife(world, person.id) ? `\n  ${person.name}'s Knife is gone, with everything it had set in motion.\n` : `\n  ${person.name} had no Knife.\n`);
  } else {
    const file = rest[0];
    if (!file || !existsSync(file)) stop("Give the path of the file that holds the Knife.");
    let raw: KnifeInput & { person?: string };
    try {
      raw = JSON.parse(readFileSync(file, "utf8")) as KnifeInput & { person?: string };
    } catch {
      // The reason could quote the file, so it is not given.
      stop("That file is not one JSON object. Nothing was changed.");
    }
    const person = world.listPeople().find((p) => p.name.toLowerCase() === String(raw.person ?? "").toLowerCase());
    if (!person) stop('The file needs "person": the name of someone in this world. Nothing was changed.');
    const made = setKnife(world, person.id, raw);
    console.log(`\n  A Knife is set for ${person.name}. Nothing of it is shown anywhere.`);
    if (!made.phases) console.log(`  ${person.name} has phases written by hand, so those stay and the Knife runs without phases of its own.`);
    count();
  }
} catch (err) {
  // A UserError says which part is missing, in words that hold nothing of the file.
  console.error(`\n  ${err instanceof UserError ? err.message : "That did not work, and nothing was changed."}\n`);
  process.exitCode = 1;
} finally {
  worlds.closeAll();
}
