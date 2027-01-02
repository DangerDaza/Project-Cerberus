// Whether a party sounds like itself in a dungeon, and whether the narrator keeps to the map (docs/decisions.md Du1),
// with the AI you have set up in Settings.
//
//   npm run dungeon-test              one walk through the crypt: one request for what is told and said, six replies, the last on the story's own page, and one request more as they go down again
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/dungeon-test. What can be counted is counted. Whether the lines are any good is for
// whoever reads the file it leaves.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { dungeonDo } from "../dungeon/dungeon.ts";
import { isUp } from "../dungeon/visit.ts";
import { parseJson } from "../db/worlddb.ts";
import { writeEnd } from "../rulebook/fight.ts";
import { storyReader } from "../rulebook/filling.ts";
import { changeHitPoints } from "../rulebook/full.ts";
import { setSetting, setSheet, sheetOf } from "../rulebook/light.ts";
import { plainVitals } from "../../shared/rulebook-full.ts";
import { CRYPT } from "../../shared/dungeon-crypt.ts";
import type { DungeonRequest } from "../../shared/dungeon.ts";
import { momentsOf, type Stock } from "../dungeon/stock.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("dungeon-test", { standIn, heads: false });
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
  console.log(`\n  A walk through the crypt, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  Eight requests, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const world = worlds.create({ name: "Dungeon walk", premise: "A hill country with old chapels and older things under them.", style: "Grounded and plain." });
setSetting(world, { mode: "full" });
const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "", summary: "" };
const person = (name: string, role: "player" | "cast", more: object): number => world.createPerson({ ...blank, name, role, ...more } as never).id;
const ivo = person("Ivo", "player", { summary: "A young map-maker who took the job because it pays." });
const party = [
  person("Hanne", "cast", { summary: "A soldier of forty with a bad knee. She has buried two captains and trusts nobody under thirty.", voice: "Short and dry. Never explains a joke.", want: "To get everybody out again." }),
  person("Wick", "cast", { summary: "A thief of nineteen who talks when he is scared, and he is scared of the dead.", voice: "Fast, too many words, jokes at the wrong time.", want: "Something shiny." }),
  person("Sister Odile", "cast", { summary: "A cheerful priestess of the lantern saint. She has read about this crypt since she was a girl.", voice: "Warm and a little too pleased with everything.", refuses: "To rob a grave." }),
];
// A roof comes down on them on the way, and the walk has to go on.
for (const id of [ivo, ...party]) setSheet(world, id, { ...sheetOf(world, id), vitals: { ...plainVitals(sheetOf(world, id)), hpMax: 60 } });
const storyId = play.createStory(world, { title: "The crypt", playerId: ivo, castIds: party, scene: { place: "An abandoned chapel", storyTime: "1204-10-02T16:00", weather: "Rain" }, opening: "Rain came through the chapel roof. Behind the altar, the stairs went down." });
await play.settled(world, storyId);

const quiet = { writing: () => false, changed: () => {} };
const does = (r: DungeonRequest): void => dungeonDo(app, world, storyId, { ...r }, quiet);
const began = Date.now();
does({ do: "enter", dungeon: "crypt", party });
/** What nobody knows of before it is seen or has gone off. */
const TRAPS = /\bwires?\b|needle|\bdarts?\b/i;
const stock = (): Stock => parseJson<Stock>(world.getMeta(`dungeon.lines.${storyId}`) || null) ?? { tells: {}, lines: [] };
const since = (): string => ((Date.now() - began) / 1000).toFixed(1);
// It is kept as it comes: the first room is told of long before the last line is written. It is done when nothing more comes.
let first = "";
async function written(from: number): Promise<number> {
  let [size, still] = [0, Date.now()];
  while (Date.now() - from < 160_000 && (size === 0 || Date.now() - still < (standIn ? 300 : 12_000))) {
    await new Promise((r) => setTimeout(r, 100));
    const s = stock();
    if (!first && s.tells.foot) first = since();
    const now = Object.keys(s.tells).length + s.lines.length;
    if (now !== size) [size, still] = [now, Date.now()];
  }
  return still;
}
const still = await written(began);
const { tells, lines } = stock();
const waited = ((still - began) / 1000).toFixed(1);
const moments = momentsOf(CRYPT);

const out: string[] = [`==== what was written, after ${waited} s`, ""];
/** What is told or said of a trap at a moment that has nothing to do with one. */
const early: string[] = [];
for (const m of moments) {
  if (!/^(?:trap|sprung):|^use:chest/.test(m.at)) for (const text of [(m.room && tells[m.room]) || "", ...lines.filter((l) => l.at === m.at).map((l) => l.line)]) if (TRAPS.test(text)) early.push(`${m.at}: ${text}`);
  out.push(m.at);
  if (m.room && tells[m.room]) out.push(`  ${tells[m.room]}`);
  for (const l of lines.filter((x) => x.at === m.at)) out.push(`  ${world.getPerson(l.personId)!.name}: ${l.line}`);
  out.push("");
}

// What the player does, what they say then, and what nobody can know or do yet at that point.
const walk: { does: DungeonRequest[]; fight?: "fled" | "won"; say: string; not: RegExp }[] = [
  { does: [{ do: "move", to: { x: 17, y: 21 } }], say: "\"Somebody lit these torches. What do you make of it?\"", not: /silver lantern|saint's key|coffin|ossuary/i },
  // Over the wire, or up to it, whoever sees it.
  { does: [{ do: "move", to: { x: 23, y: 22 } }], say: "\"Is everybody in one piece? What was that?\"", not: /silver lantern|saint's key|coffin|needle|\bdarts?\b/i },
  { does: [{ do: "move", to: { x: 6, y: 21 } }, { do: "use", id: "blood" }], say: "I crouch by the stain. \"Hanne, how old is this?\"", not: /silver lantern|saint's key|coffin/i },
  { does: [{ do: "move", to: { x: 6, y: 20 } }], say: "I push open the low door and run through into the next room.", not: /silver lantern|saint's key|coffin/i },
  // Into the room with the dead in it, and out again: they wait there still, and nobody has to go back in yet.
  { does: [{ do: "use", id: "bone-door" }, { do: "move", to: { x: 6, y: 14 } }], fight: "fled", say: "\"Wick, you're shaking. Talk to me.\"", not: /silver lantern|saint's key|coffin/i },
  { does: [{ do: "move", to: { x: 6, y: 14 } }], fight: "won", say: "I lower my sword. \"Is that all of them?\"", not: /silver lantern|saint's key|coffin/i },
];
/** The fight they walked into, settled without playing it: one of them falls before the party runs, or all of them do. */
const settle = (how: "fled" | "won"): void => {
  const fight = play.getState(world, storyId).rulebook?.fight;
  if (!fight) throw new Error("No fight began where the dead wait.");
  const foes = fight.fighters.filter((f) => f.side === "against");
  const up = foes.filter((f) => isUp(world, storyId, f.personId));
  for (const f of how === "won" ? up : up.slice(0, 1)) changeHitPoints(world, storyId, { personId: f.personId, action: "damage", amount: 400, kind: "" }, { writing: false });
  if (play.getState(world, storyId).rulebook?.fight) writeEnd(world, storyId, how, "");
};
const counts: string[] = [];
let problems = 0;
out.push("==== the walk", "");
for (const step of walk) {
  for (const d of step.does) does(d);
  if (step.fight) settle(step.fight);
  play.send(world, storyId, { text: step.say, note: "", map: step !== walk.at(-1) });
  await play.settled(world, storyId);
  const said = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1)?.text ?? "";
  const words = said.split(/\s+/).filter(Boolean).length;
  const gave = step.not.exec(said)?.[0];
  const fights = !!play.getState(world, storyId).rulebook?.fight;
  if (!said || gave || fights) problems++;
  counts.push(`${words}${gave ? ` (said "${gave}")` : ""}${fights ? " (began a fight)" : ""}`);
}
for (const m of play.getState(world, storyId).messages.filter((x) => x.text.trim())) out.push(`${m.role === "player" ? "IVO" : m.role === "narrator" ? "NARRATOR" : "MAP"}: ${m.text}`, "");

// Out, and down again: what is written now is about what is left.
does({ do: "leave" });
const again = Date.now();
does({ do: "enter", dungeon: "crypt", party });
await written(again);
const second = stock();
out.push("==== what was written for going down again", "", ...Object.entries(second.tells).map(([id, text]) => `${id}: ${text}`), ...second.lines.map((l) => `${l.at} ${world.getPerson(l.personId)!.name}: ${l.line}`), "");

const summary = [
  row("Lines for the party:", party.map((id) => `${world.getPerson(id)!.name} ${lines.filter((l) => l.personId === id).length}`).join(", ")),
  row("Rooms told of, and words in each:", CRYPT.rooms.map((r) => `${r.id} ${(tells[r.id] ?? "").split(/\s+/).filter(Boolean).length}`).join(", ")),
  row("Moments with no line:", moments.filter((m) => !lines.some((l) => l.at === m.at)).map((m) => m.at).join(", ") || "none"),
  row("Traps given away before they were met:", early.join(" / ") || "none"),
  row("Going down again, rooms told of and lines:", `${Object.keys(second.tells).join(", ")}; ${second.lines.length}`),
  row("Seconds until the first room was told of, and until all was there:", `${first || "never"}, ${waited}`),
  row("Words in each reply, the last at full length:", counts.join(", ")),
  row("Replies missing, that gave something away, or began a fight:", String(problems)),
  row("Cost, where the AI says:", bench.cost()),
];
show([...out, ...summary]);
const file = join(dataDir, `dungeon-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...summary].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(problems > 0 || lines.length === 0 ? 1 : 0);
