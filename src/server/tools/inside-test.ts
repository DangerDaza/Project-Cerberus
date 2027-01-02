// Whether the AI that keeps the links finds out what is inside what (docs/decisions.md We12 to We15), with the AI you
// have set up in Settings.
//
//   npm run inside-test               a small made-up world with a known answer: one request
//   ... -- --world <file>             also a backup of a world of your own, in a copy: one request more. It says where
//                                     each place was put, and nothing else that is written there
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/inside-test.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { upFrom } from "../db/places.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { allBonds } from "../links/bonds.ts";
import { NO_CONTINENT, NO_REGION, placeWorld } from "../links/placing.ts";
import { linkByHand, linksJob } from "../links/web.ts";

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const own = args.has("--world") ? argv[argv.indexOf("--world") + 1] : undefined;
const bench = openBench("inside-test", { standIn, heads: false });
const { app, worlds, dataDir } = bench;
const job = linksJob(app);
if (!job) {
  console.error("\n  No AI is set up yet.\n");
  bench.close(1);
}
if (!standIn) {
  console.log(`\n  Where the places of a world lie, with "${job!.row.name}" (${job!.model}).\n  ${own ? "Two requests" : "One request"}, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

/** Every place with all that it is in, outermost last. */
function ladder(world: WorldDb): string[] {
  const all = world.allPlaces();
  const byId = new Map(all.map((p) => [p.id, p]));
  return all.map((p) => [...upFrom(byId, p.id).map((x) => `${x.name}${x.size ? ` (${x.size})` : ""}`), "the world"].join(" > "));
}
const seats = (world: WorldDb): string[] => allBonds(world).filter((b) => b.type === "SEAT").map((b) => `${b.from.name} has its seat at ${b.to.name}`);

const out: string[] = [];
let problems = 0;

// The made-up world. A scripted stand-in only reads plain sentences, so those are there for it alone.
const plain = (text: string): string => (standIn ? ` ${text}` : "");
const world = worlds.create({ name: "Marrow Coast", premise: `A cold coast of fishing towns and bad roads.${plain("There are lands beyond.")}`, style: "Plain." });
const places: [string, string, string][] = [
  ["The sick room", "The Lanternhall", `Six cots and a smell of vinegar.${plain("The sick room is inside the site of The Lanternhall. The Lanternhall is inside the city of Wrackham.")}`],
  ["The long kitchen", "The Lanternhall", `Where the wardens eat.${plain("The long kitchen is inside the site of The Lanternhall.")}`],
  ["Eel Market", "Wrackham", `Wet stones, loud before dawn.${plain("Eel Market is inside the city of Wrackham.")}`],
  ["The Gannet", "", `An inn on the quay at Port Sollen, two days north of Wrackham by cart.${plain("The Gannet is inside the city of Port Sollen.")}`],
  ["The Blackfen", "Outside every town", "Miles of bog between Wrackham and the hills."],
];
for (const [name, area, description] of places) world.createPlace({ name, area, description });
const person = world.createPerson({ name: "Odile Marsh", role: "cast", summary: `Head of the Lantern Wardens, who have their hall, the Lanternhall, on the hill in Wrackham. As a girl she heard tales of Ysmere, a drowned city nobody believes in.${plain("The Lantern Wardens has its seat at The Lanternhall.")}`, look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });
linkByHand(world, { type: "MEMBER", kind: "leads", from: person.id, toName: "The Lantern Wardens" });

const { made } = await placeWorld(app, world, null);
const lies = ladder(world).map((l) => l.replace(/ \([a-z]+\)/g, ""));
const expected = [
  `The sick room > The Lanternhall > Wrackham > ${NO_REGION} > ${NO_CONTINENT} > the world`,
  `The long kitchen > The Lanternhall > Wrackham > ${NO_REGION} > ${NO_CONTINENT} > the world`,
  `Eel Market > Wrackham > ${NO_REGION} > ${NO_CONTINENT} > the world`,
  `The Gannet > Port Sollen > ${NO_REGION} > ${NO_CONTINENT} > the world`,
  ...(standIn ? [] : [`The Blackfen > ${NO_REGION} > ${NO_CONTINENT} > the world`]),
];
const same = (l: string): string => l.toLowerCase().replace(/\bthe /g, "");
for (const e of expected) {
  const right = lies.some((l) => same(l) === same(e));
  if (!right) problems++;
  out.push(row(e.split(" > ")[0]!, right ? "right" : `WRONG, should be: ${e}`));
}
const seated = seats(world).length === 1;
const loose = made.filter((m) => !["lanternhall", "wrackham", "port sollen", "unnamed region", "unnamed continent"].includes(same(m)));
if (!seated) problems++;
if (loose.length > 0) problems++;
out.push(row("The wardens' seat is their hall", seated ? "right" : "WRONG"), row("Places made that nothing lies in", loose.join(", ") || "none"), "", ...ladder(world), ...seats(world));

if (own) {
  const copy = worlds.restore(readFileSync(own));
  const before = copy.allPlaces().length;
  const r = await placeWorld(app, copy, null);
  out.push("", `==== ${copy.getMeta("name")}: ${before} places, ${r.placed} put inside another, added: ${r.made.join(", ") || "none"}`, "", ...ladder(copy), ...seats(copy));
}

out.push("", row("Problems in the made-up world:", String(problems)), row("Cost, where the AI says:", bench.cost()));
show(out);
const file = join(dataDir, `inside-test-${bench.stamp}.txt`);
writeFileSync(file, out.join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(problems > 0 ? 1 : 0);
