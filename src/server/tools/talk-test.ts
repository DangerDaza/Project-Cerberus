// Whether people talk in whole sentences, with the AI you have set up in Settings.
//
//   npm run talk-test                 plays one scene three ways: the narrator's rules as they were,
//                                     the rules as they are, and the rules as they are with the
//                                     people's cards and the world's style written less clipped too
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/talk-test. The counts are made by code;
// whether it reads well is for whoever reads the scenes, which are saved whole.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { usePromptEdits } from "../edited.ts";
import { measureTalk, rulesBefore } from "./talk.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("talk-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

const SAID = [
  "I hold up my hand and let four small lights drift out ahead of us, to show the way and whatever is waiting in it.",
  "\"What do you all make of this place?\"",
  "I crouch by the old door and run my fingers along the frame. \"Can you open it?\"",
  "\"We could turn back now, and nobody would think less of us.\"",
  "I sit down on the bottom step and pass the water round. \"Tell me something about yourselves. Anything.\"",
  "\"All right. Who goes first?\"",
];

const ARMS = [
  { name: "The rules as they were", before: true, clipped: true },
  { name: "The rules as they are", before: false, clipped: true },
  { name: "The rules as they are, cards and style reworded", before: false, clipped: false },
];

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  const replies = ARMS.length * (SAID.length + 1);
  console.log(`\n  How people talk, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${replies} replies, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const out: string[] = [];
const counts: string[] = [];
let failed = false;
for (const arm of ARMS) {
  const world = worlds.create({
    name: `Talk test: ${arm.name}`,
    premise: "A salt-mining town over old tunnels, where a hired company goes down after the people who do not come back up.",
    style: arm.clipped ? "Two or three grounded paragraphs a reply. Blunt mining-town speech, no modern slang." : "Two or three grounded paragraphs a reply. People speak plainly and frankly, in full, natural sentences, with no modern slang.",
  });
  const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "" };
  const corin = world.createPerson({ ...blank, name: "Corin", role: "player", summary: "The character you play. New to the company, with a little magic.", voice: "", sampleLines: "" }).id;
  const cast = [
    world.createPerson({
      ...blank, name: "Teska Rone", role: "cast", summary: "The company's lock-breaker, amused by nearly everything.",
      voice: "Low, unhurried and teasing. Jokes when things are bad.",
      sampleLines: arm.clipped ? "\"Relax. If it were trapped you'd know.\"\n\"Two pins and a prayer. Hush.\"" : "\"Relax, love, because if that door were trapped you'd have heard me screaming about it by now.\"\n\"It's two pins and a prayer, so hush a moment and let me listen to it.\"",
    }).id,
    world.createPerson({
      ...blank, name: "Marshal Oda Penn", role: "cast", summary: "She leads the company and counts everyone back out.",
      voice: "Clipped and level. Gives orders as statements.",
      sampleLines: arm.clipped ? "\"Down in order. Up in order. That is the plan.\"\n\"Noted. No.\"" : "\"We go down in order and we come back up in order, and that is the whole of the plan.\"\n\"I have noted your opinion, and the answer is still no.\"",
    }).id,
  ];
  world.createPlace({ name: "The third gallery", description: "A dry brick tunnel with a locked iron door at its end and steps going down beside it." });
  usePromptEdits(arm.before ? { narrator: rulesBefore() } : {});
  const storyId = play.createStory(world, {
    title: "The third gallery", playerId: corin, castIds: cast,
    scene: { place: "The third gallery", storyTime: "0904-03-11T10:00", weather: "Dry and cold" },
    opening: "Corin, Teska and the Marshal reach the third gallery, where their lantern has just gone out. Nothing threatens them yet.",
  });
  await play.settled(world, storyId);
  for (const text of SAID) {
    play.send(world, storyId, { text, note: "" });
    await play.settled(world, storyId);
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
  const t = measureTalk(messages.filter((m) => m.role === "narrator").map((m) => m.text));
  counts.push(arm.name, row("  Spoken lines, and sentences in them:", `${t.lines}, ${t.sentences}`), row("  Words in the middle sentence:", String(t.median)), row("  Sentences under five words:", `${Math.round(t.short * 100)}%`), row("  How much of the replies is speech:", `${Math.round(t.share * 100)}%`), "");
  if (failed) break;
}

show([...out, ...counts, row("Cost, where the AI says:", bench.cost())]);
const file = join(dataDir, `talk-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...counts].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
