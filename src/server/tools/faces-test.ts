// Whether people the narrator makes up get a row of their own when they speak,
// with the AI you have set up in Settings.
//
//   npm run faces-test                plays one scene among strangers two ways: what the
//                                     narrator was told before, and what it is told now
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/faces-test. Both scenes start after an
// opening in which a stranger's words stand in the narration, because that is
// what a story where it went wrong looks like. The counts are made by code.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { usePromptEdits } from "../edited.ts";
import { countFaces, promptsBefore } from "./faces.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("faces-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });
// Somebody kept as a person would be in the cast from then on, and this is about those who are not.
app.setSetting("newcomers.on", false);

const OPENING = `The wash-house is all steam and slapping linen. Three women work at the long trough, and a boy feeds the fire under the copper.

"Mind the step, it's been wet since my mother's day," says the nearest of them, without turning round.

[Ressa Vane] "I told you it would be loud in here, and you said you liked loud." She pulls the door shut behind you both.`;

const SAID = [
  "I nod to the women at the trough. \"Good morning. What do they call you all?\"",
  "I crouch by the boy at the copper. \"And what do they pay you for this?\"",
  "\"Has anyone here seen a man with a burnt hand this week?\"",
  "I wait and let them talk it over between themselves.",
  "I go out to the yard, where a carter is unloading soap. \"Need a hand with that?\"",
];

const ARMS = [
  { name: "What the narrator was told before", before: true },
  { name: "What it is told now", before: false },
];

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  Strangers who speak, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${ARMS.length * (SAID.length + 1)} replies, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const out: string[] = [];
const counts: string[] = [];
let failed = false;
for (const arm of ARMS) {
  const world = worlds.create({
    name: `Faces test: ${arm.name}`,
    premise: "A crowded river town of trades and lodging houses, where everyone has an opinion and says it.",
    style: "Two or three grounded paragraphs and one principal character per reply; others act briefly. New faces fill every street and are invented freely, with names.",
  });
  const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "" };
  const player = world.createPerson({ ...blank, name: "Corin", role: "player", summary: "The character you play. Looking for a man with a burnt hand." }).id;
  const ressa = world.createPerson({ ...blank, name: "Ressa Vane", role: "cast", summary: "Corin's friend, a clerk who knows the town.", voice: "Warm and wry." }).id;
  world.createPlace({ name: "The wash-house", description: "A long stone trough, a copper over a fire, and a yard behind." });
  usePromptEdits(arm.before ? promptsBefore() : {});
  const storyId = play.createStory(world, { title: "The wash-house", playerId: player, castIds: [ressa], scene: { place: "The wash-house", storyTime: "0904-03-11T10:00", weather: "Dry and cold" }, opening: "Corin and Ressa step into the wash-house." });
  await play.settled(world, storyId);
  const first = play.getState(world, storyId).messages.findLast((m) => m.role === "narrator")!;
  failed ||= first.variant?.status === "failed";
  if (!failed) {
    play.editMessage(world, storyId, first.id, OPENING);
    for (const text of SAID) {
      play.send(world, storyId, { text, note: "" });
      await play.settled(world, storyId);
    }
  }
  usePromptEdits({});
  const messages = play.getState(world, storyId).messages;
  out.push(`==== ${arm.name}`, "");
  for (const m of messages) {
    if (m.role !== "player" && m.role !== "narrator") continue;
    out.push(`${m.role === "player" ? "PLAYER" : "NARRATOR"}: ${m.text}`, "");
    if (m.variant?.status === "failed") {
      failed = true;
      out.push(`  (failed: ${m.variant.failure?.title ?? ""} ${m.variant.failure?.detail ?? ""})`, "");
    }
  }
  const replies = messages.filter((m) => m.role === "narrator" && m.id !== first.id).map((m) => m.text);
  const f = countFaces(replies, ["Corin", "Ressa Vane"]);
  counts.push(
    arm.name,
    row("  Spoken by strangers, in a row of their own:", String(f.marked)),
    row("  Spoken inside the narration:", String(f.unmarked.length)),
    row("  Strangers who got a row:", f.strangers.join(", ") || "nobody"),
    row("  The player's character marked, which should be 0:", String(replies.filter((r) => /^\[Corin\]/m.test(r)).length)),
    "",
  );
  if (failed) break;
}

show([...out, ...counts, row("Cost, where the AI says:", bench.cost())]);
const file = join(dataDir, `faces-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...counts].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
