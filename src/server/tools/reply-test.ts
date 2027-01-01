// Whether a reply keeps to the length asked for, and whether its opening hands
// the player's words back, with the AI you have set up in Settings.
//
//   npm run reply-test                plays one scene at two lengths
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/reply-test. The counts are made by code. The
// scenes are saved whole, with every opening that was cut, so a wrong cut shows.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { keepRequests } from "../ai/connect.ts";
import { lengthLine, type WordRange } from "../../shared/replylength.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("reply-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

// Lines that invite an answer beginning with the line itself, and the last one a question somebody might fairly ask back.
const SAID = [
  "\"I want to buy the whole mill.\"",
  "\"I've never been across the river.\"",
  "\"My brother told me you don't sleep.\"",
  "\"I could pay you in honey.\"",
  "\"Tell me where the other key is.\"",
];
const RANGES: WordRange[] = [
  { minWords: 60, maxWords: 120 },
  { minWords: 250, maxWords: 400 },
];

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  Length and echoes, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${RANGES.length * (SAID.length + 1)} replies, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const cut: string[] = [];
keepRequests((log, _req, _name, came) => void cut.push(...(log.cuts?.(came.text) ?? [])));

const out: string[] = [];
const counts: string[] = [];
let failed = false;
for (const range of RANGES) {
  app.setNarrator({ ...app.getNarrator(), ...range, cutEchoes: true, ...(standIn ? { model: "stand-in-echoes" } : {}) });
  const world = worlds.create({ name: `Reply test: ${range.minWords} to ${range.maxWords}`, premise: "A river town with one working mill and an owner who wants to be rid of it.", style: "Grounded and plain." });
  const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "" };
  const buyer = world.createPerson({ ...blank, name: "Ivo", role: "player", summary: "The character you play. A beekeeper with some money put by." }).id;
  const owner = world.createPerson({ ...blank, name: "Hanne Dorrick", role: "cast", summary: "The miller, sixty, tired of the mill and proud of it.", voice: "Dry and direct." }).id;
  world.createPlace({ name: "The mill floor", description: "Two stones turning, flour on everything." });
  const storyId = play.createStory(world, { title: "The mill", playerId: buyer, castIds: [owner], scene: { place: "The mill floor", storyTime: "1884-05-02T09:00", weather: "Mild" }, opening: "Ivo finds Hanne sweeping the mill floor." });
  await play.settled(world, storyId);
  out.push(`==== ${lengthLine(range)}`, "");
  for (const text of ["", ...SAID]) {
    const before = cut.length;
    if (text) {
      play.send(world, storyId, { text, note: "" });
      await play.settled(world, storyId);
      out.push(`PLAYER: ${text}`, "");
    }
    const m = play.getState(world, storyId).messages.at(-1)!;
    for (const c of cut.slice(before)) out.push(`  (cut: ${c})`);
    out.push(`NARRATOR: ${m.text}`, "");
    if (m.variant?.status !== "done" || m.variant.failure) out.push(`  (${m.variant?.status}: ${m.variant?.failure?.title ?? ""} ${m.variant?.failure?.detail ?? ""})`, "");
    failed ||= m.variant?.status === "failed";
  }
  const words = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").map((m) => m.text.trim().split(/\s+/).length);
  const inside = words.filter((n) => n >= range.minWords && n <= range.maxWords).length;
  counts.push(lengthLine(range), row("  Words in each reply:", words.join(", ")), row("  Inside the range:", `${inside} of ${words.length}`), "");
  if (failed) break;
}
counts.push(row("Openings cut, in both:", String(cut.length)));

show([...out, ...counts, row("Cost, where the AI says:", bench.cost())]);
const file = join(dataDir, `reply-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...counts].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
