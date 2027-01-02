// Whether the narrator brings a party to a dungeon when the story comes to one and at no other time, and what the AI
// makes of the rooms (docs/decisions.md Du15 to Du17), with the AI you have set up in Settings.
//
//   npm run place-test                one short story: eight replies, two dungeons given their words, one walked into
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/place-test. What can be counted is counted. Whether the places are any good is for
// whoever reads the file it leaves.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { dressPlace } from "../dungeon/dress.ts";
import { dungeonDo } from "../dungeon/dungeon.ts";
import { callOf, placesIn } from "../dungeon/places.ts";
import { parseJson } from "../db/worlddb.ts";
import { storyReader } from "../rulebook/filling.ts";
import { setSetting } from "../rulebook/light.ts";
import type { Dungeon, DungeonRequest } from "../../shared/dungeon.ts";
import type { Stock } from "../dungeon/stock.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("place-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

try {
  storyReader(app, "No AI is set up.");
  if (!bench.narrator) throw new Error();
} catch {
  console.error("\n  No AI is set up yet.\n");
  bench.close(1);
}
if (!standIn) {
  console.log(`\n  A story that comes to two dungeons, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  Eleven requests, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const world = worlds.create({ name: "Salt country", premise: "A poor coast where salt is boiled from the sea, and old things lie under the hills.", style: "Grounded and plain." });
setSetting(world, { mode: "full" });
const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "", summary: "" };
const person = (name: string, role: "player" | "cast", more: object): number => world.createPerson({ ...blank, name, role, ...more } as never).id;
const ivo = person("Ivo", "player", { summary: "A young map-maker who takes what work there is." });
const hanne = person("Hanne", "cast", { summary: "A soldier of forty with a bad knee, who travels with Ivo.", voice: "Short and dry.", want: "To get everybody out again." });
const brede = person("Brede", "cast", { summary: "Keeps the inn at Saltby. His niece Maren has been missing for two days.", voice: "Slow. He is ashamed to ask for help." });
const storyId = play.createStory(world, {
  title: "Saltby",
  playerId: ivo,
  castIds: [hanne, brede],
  scene: { place: "The inn at Saltby", storyTime: "1204-10-02T16:00", weather: "Wind" },
  opening: "The inn at Saltby smelled of smoke and brine. Brede set down two bowls and did not go away again.",
});
await play.settled(world, storyId);

const quiet = { writing: () => false, changed: () => {} };
const does = (r: DungeonRequest): void => dungeonDo(app, world, storyId, { ...r }, quiet);
const at = (): string[] => placesIn(world, storyId).filter((p) => p.here).map((p) => p.d.name);
const lines = (): number => world.rules.open.list("dungeon_place", { storyId }).length;
const seconds = async (work: () => Promise<unknown>): Promise<string> => {
  const from = Date.now();
  await work();
  return ((Date.now() - from) / 1000).toFixed(1);
};

const out: string[] = [];
const counts: string[] = [];
let problems = 0;
/** What a stand-in is told to do, where the narrator should bring them somewhere. */
const scripted = (name: string, more: string): string => (standIn ? ` This comes to a dungeon: ${name}; ${more}.` : "");

async function say(what: string, text: string, brings: boolean): Promise<void> {
  const before = lines();
  const heard = new Set(play.getState(world, storyId).messages.map((m) => m.id));
  play.send(world, storyId, { text, note: "" });
  await play.settled(world, storyId);
  // All of it: a rest or a roll in the middle makes two messages of one reply.
  const said = play.getState(world, storyId).messages.filter((m) => m.role === "narrator" && !heard.has(m.id)).map((m) => m.text).join("\n\n");
  const came = lines() > before;
  const wrong = !said || came !== brings || /<\/?dungeon/i.test(said);
  if (wrong) problems++;
  counts.push(`${what}: ${came ? "brought them" : "did not"}${wrong ? " (WRONG)" : ""}`);
  out.push(`IVO: ${text}`, "", `NARRATOR: ${said}`, "", ...(came ? [`[the way in: ${at().join(", ")}]`, ""] : []));
}
/** What was written for a place, as it will be read. */
async function look(): Promise<{ d: Dungeon; words: string } | null> {
  const place = placesIn(world, storyId).find((p) => p.here);
  if (!place) return null;
  const took = await seconds(async () => dressPlace(app, world, storyId, place.d.id));
  const kept = callOf(world, place.d.id)!;
  const d = placesIn(world, storyId).find((p) => p.d.id === place.d.id)!.d;
  const things = d.things.filter((t) => t.id !== d.out);
  const words = `${Object.keys(kept.words?.rooms ?? {}).length} of ${d.rooms.length} rooms, ${Object.keys(kept.words?.things ?? {}).length} of ${things.length} things, ${Object.keys(kept.words?.foes ?? {}).length} of ${d.foes.length} that wait, key ${kept.words?.key ?? "none"}, prize ${kept.words?.prize ?? "none"}, after ${took} s more`;
  if (!kept.words) problems++;
  out.push(`==== ${d.name}`, "", JSON.stringify(kept.call), "", ...d.rooms.map((r) => `${r.id} ${r.name}: ${r.found}`), "", ...things.map((t) => `${t.id} ${t.look}, ${t.name}: ${t.act ? `${t.act.tells} [${[t.act.finds, t.act.gives].filter(Boolean).join("; ")}]` : "-"}`), "", ...d.foes.map((f) => `${f.room} ${[...new Set(f.groups.flat().map((g) => g.look))].join(", ")}: ${f.comes}`), "", ...d.doors.map((x) => `${x.name}${x.needs ? ` (${x.needs})` : ""}: ${x.tells}`), "");
  return { d, words };
}

await say("Asking about work", "\"You want to say something, Brede. Say it.\"", false);
await say("Hearing where she went", "\"Where was Maren going, the last time anybody saw her?\"", false);
await say("The inn's own cellar", "I go down into the inn's cellar with Brede to fetch a lantern and some oil, and come back up.", false);
await say("Coming to the place", `We take the lantern and walk out to the old burial place where Maren was last seen, until we stand in front of the way down.${scripted("The Salt Crypt", "who=dead ground=crypt size=small; for a lost girl")}`, true);
const first = await look();
const name = first?.d.name ?? "The Salt Crypt";
await say("Saying that they go in", `I light the lantern and go down the steps into the dark, Hanne behind me.${scripted(name, "who=dead")}`, true);
const same = placesIn(world, storyId).length === 1;
if (!same) problems++;

let told = "";
if (first) {
  does({ do: "enter", dungeon: first.d.id, party: [hanne] });
  const stock = (): Stock => parseJson<Stock>(world.getMeta(`dungeon.lines.${storyId}`) || null) ?? { tells: {}, lines: [] };
  const from = Date.now();
  let [size, still] = [0, Date.now()];
  while (Date.now() - from < 160_000 && (size === 0 || Date.now() - still < (standIn ? 300 : 12_000))) {
    await new Promise((r) => setTimeout(r, 100));
    const n = Object.keys(stock().tells).length + stock().lines.length;
    if (n !== size) [size, still] = [n, Date.now()];
  }
  const s = stock();
  told = `${Object.keys(s.tells).length} of ${first.d.rooms.length} rooms told of, ${s.lines.length} lines, after ${((still - from) / 1000).toFixed(1)} s`;
  out.push("==== as it is walked", "", ...first.d.rooms.map((r) => `${r.name}: ${s.tells[r.id] ?? "-"}`), "", ...s.lines.map((l) => `${l.at} ${world.getPerson(l.personId)!.name}: ${l.line}`), "");
  does({ do: "leave" });
}
await say("Away from it again", "We are out again, without her. We walk back to the inn, and I tell Brede that we have to rest before we try once more.", false);
await say("Wolf tracks to a cave", `In the morning a shepherd shows us wolf tracks with a scrap of Maren's shawl beside them. We follow them up the hill until we stand at the mouth of the cave they go into.${scripted("The Wolf Cave", "who=beasts ground=cave size=small; for a scrap of shawl")}`, true);
const second = await look();

const summary = [
  row("What each reply should have done, and did:", counts.join("; ")),
  row("The same place when they said that they went in:", same ? "yes" : "NO, a second one was made"),
  row("The first, in the AI's words:", first?.words ?? "nobody came to one"),
  row("Walked into:", told || "no"),
  row("The second, in the AI's words:", second?.words ?? "nobody came to one"),
  row("Problems:", String(problems)),
  row("Cost, where the AI says:", bench.cost()),
];
show([...out, ...summary]);
const file = join(dataDir, `place-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...summary].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(problems > 0 ? 1 : 0);
