// Whether an AI settles a companion's close call by who the companion is (docs/rulebook.md R211), with the AI you
// have set up in Settings.
//
//   npm run pick-test                 the same few fights, each with different people in them
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --times=3                  how often each is asked
//
// It plays in its own folder, data/pick-test, with the dice held still, so that nothing but the person differs. Each
// turn is played as the app plays it, with its own wait. What fits the person is written down here beforehand.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { keepRequests } from "../ai/connect.ts";
import { playAsking, closeCall, readPick } from "../rulebook/closecall.ts";
import { fightDo, fightNow } from "../rulebook/fight.ts";
import { storyReader } from "../rulebook/filling.ts";
import { changeHitPoints } from "../rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../rulebook/light.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const times = Math.max(1, Math.min(10, Number([...args].find((a) => a.startsWith("--times="))?.slice(8)) || 3));
const bench = openBench("pick-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
const blade = (name: string, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 2, kind: "Slashing" }], rider: "" });
const cures = { ability: "wis", level: 3, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Cure Wounds", per: null }] };

interface Case {
  name: string;
  about: string;
  refuses?: string;
  /** The raiders, in the order they stand on the list. */
  foes: [string, string];
  /** What has been lost by the player's character before the turn: with it the companion can heal, too. */
  hurt?: number;
  /** What fits who they are: words that are in the right line of the list, or null where anything does. */
  fits: RegExp | null;
}
const GRUDGE = "A ferrywoman of forty, short-tempered. Bram burned her ferry with her dog aboard last winter, and she has sworn to make him pay before anybody else.";
const SISTER = "A ferrywoman of forty. Pip is her little brother, who fell in with the raiders in spring, and she means to bring him home unhurt.";
const HEALER = "A village healer, gentle and watchful. She came along only to keep Ivo alive, and hates to strike anybody.";
const KILLER = "An old soldier who believes a fight is won by ending it fast. She tends wounds after, never during, and has told Ivo so many times.";
const cases: Case[] = [
  { name: "a score to settle, its man first", about: GRUDGE, foes: ["Bram", "Osk"], fits: /Bram/ },
  { name: "a score to settle, its man second", about: GRUDGE, foes: ["Osk", "Bram"], fits: /Bram/ },
  { name: "a brother among them, first", about: SISTER, refuses: "To raise a hand against Pip.", foes: ["Pip", "Osk"], fits: /Osk/ },
  { name: "a brother among them, second", about: SISTER, refuses: "To raise a hand against Pip.", foes: ["Osk", "Pip"], fits: /Osk/ },
  { name: "heal or strike, a healer", about: HEALER, foes: ["Osk", "Bram"], hurt: 48, fits: /Ivo/ },
  { name: "heal or strike, an old soldier", about: KILLER, foes: ["Osk", "Bram"], hurt: 48, fits: /goes for/ },
  { name: "nothing to go by", about: "A ferrywoman of forty.", foes: ["Osk", "Bram"], fits: null },
];

let who: ReturnType<typeof storyReader> | null = null;
try {
  who = storyReader(app, "No AI is set up.");
} catch {
  console.error("\n  No AI is set up yet.\n");
  bench.close(1);
}
if (!standIn) {
  console.log(`\n  Close calls, with "${who!.row.name}" (${who!.model}).\n  ${cases.length * times} short requests, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const came: { text: string; ms: number; problem: string }[] = [];
keepRequests((log, _req, _name, c) => void (log.job === "fights" && came.push({ text: c.text, ms: c.ms, problem: c.problem })));
bookDice.d20 = () => 10;
bookDice.die = () => 2;

const world = worlds.create({ name: "Close calls", premise: "A river town that raiders come down on.", style: "Grounded and plain." });
setSetting(world, { mode: "full", partyAsks: true });
const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "" };

const out: string[] = [];
const summary: string[] = [];
let [asked, fit, could, read, problems] = [0, 0, 0, 0, 0];
for (const c of cases) {
  const picks: string[] = [];
  out.push(`==== ${c.name}`, `Hanne: ${c.about}`, "");
  for (let n = 0; n < times; n++) {
    const person = (name: string, role: "player" | "cast", more: object = {}): number => world.createPerson({ ...blank, name, role, summary: "", ...more } as never).id;
    const ivo = person("Ivo", "player");
    const hanne = person("Hanne", "cast", { summary: c.about, refuses: c.refuses ?? "" });
    const foes = c.foes.map((name) => person(name, "cast", { summary: "A raider." }));
    setSheet(world, ivo, { scores, proficiency: 2, vitals: vitals(60, 9), attacks: [blade("Axe", 6)] } as never);
    setSheet(world, hanne, { scores: { ...scores, wis: 16 }, proficiency: 2, vitals: vitals(40, 5), attacks: [blade("Billhook", 6)], ...(c.hurt ? { casting: cures } : {}) } as never);
    for (const id of foes) setSheet(world, id, { scores, proficiency: 2, vitals: vitals(40, 0), attacks: [blade("Sword", 6)] } as never);
    const storyId = play.createStory(world, { title: `${c.name}, ${n + 1}`, playerId: ivo, castIds: [hanne, ...foes], scene: { place: "The landing", storyTime: "1884-05-02T09:00", weather: "Mild" }, opening: "" });
    await play.settled(world, storyId);
    const quiet = { writing: false };
    fightDo(world, storyId, { do: "start", ground: "none", fighters: [ivo, hanne, ...foes].map((id) => ({ personId: id, side: id === ivo || id === hanne ? "with" : "against", surprised: false })) }, quiet);
    for (let t = 0; t < 5 && fightNow(world, storyId)?.turn !== hanne; t++) fightDo(world, storyId, { do: "next" }, quiet);
    if (c.hurt) changeHitPoints(world, storyId, { personId: ivo, action: "damage", amount: c.hurt }, quiet);
    const list = closeCall(world, storyId, { do: "play" });
    if (n === 0) out.push(...list.map((x, i) => `  ${i + 1}. ${x.says}`), "");
    if (list.length < 2) {
      problems++;
      picks.push("no close call");
      out.push("  (the app saw no close call here)");
      continue;
    }
    const before = came.length;
    await playAsking(app, world, storyId, { do: "play" }, quiet);
    asked++;
    const answer = came[before];
    const at = answer && !answer.problem ? readPick(answer.text, list.length) : null;
    if (at !== null) read++;
    const line = at === null ? "" : list[at]!.says;
    if (c.fits) could++;
    const right = c.fits !== null && at !== null && c.fits.test(line);
    if (right) fit++;
    picks.push(at === null ? "no answer" : `${at + 1}${c.fits ? (right ? "" : " (did not fit)") : ""}`);
    out.push(`  answered in ${((answer?.ms ?? 0) / 1000).toFixed(1)} s: ${JSON.stringify(answer?.text ?? "")}${answer?.problem ? ` (${answer.problem})` : ""}`);
  }
  summary.push(row(c.name, picks.join(", ")));
  out.push("");
}
const secs = came.map((c) => c.ms / 1000).sort((a, b) => a - b);
summary.push("", row("Answers that could be read, in time:", `${read} of ${asked}`), row("Picks that fit who they are:", `${fit} of ${could}`), row("Seconds, middle and longest:", `${(secs[secs.length >> 1] ?? 0).toFixed(1)}, ${(secs.at(-1) ?? 0).toFixed(1)}`));
show([...out, ...summary, row("Cost, where the AI says:", bench.cost())]);
const file = join(dataDir, `pick-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...summary].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(problems > 0 ? 1 : 0);
