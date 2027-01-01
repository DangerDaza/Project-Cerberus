// Whether people the narrator makes up get a row of their own when they speak,
// with the AI you have set up in Settings.
//
//   npm run faces-test                plays one scene among strangers two ways: what the
//                                     narrator was told before, and what it is told now
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/faces-test. Both scenes go on from
// the same six replies, in which every stranger's words stand in the narration,
// because that is what a story where it went wrong looks like. The counts are
// made by code, and only of what the AI wrote.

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

/**
 * The story before the test begins: what the player did and the reply to it. Written by hand, and saved over a
 * stand-in's replies, so it costs nothing. The friend's lines are marked and every stranger's stand in the narration.
 */
const BEFORE: { text: string; reply: string }[] = [
  {
    text: "",
    reply: `The ferry stairs are slick and crowded, and a boy is selling eels out of a bucket at the top of them.

"Two for a penny, and they were swimming this morning," he tells you, holding one up by the middle.

[Ressa Vane] "Don't look at the eel, because if you look at it you've bought it." She steers you past him by the elbow.`,
  },
  {
    text: "\"Where do we start?\"",
    reply: `[Ressa Vane] "With the landlord at the Anchor, since he hears everything and can't keep any of it in." She is already crossing the street.

The Anchor's landlord is rolling a barrel through his own front door. "We're not open, and if it's about the window I've paid for the window," he says, and sets his foot against the barrel to stop it.`,
  },
  {
    text: "\"It's not about the window. We're looking for a man with a burnt hand.\"",
    reply: `The landlord scratches his jaw and looks past you at the street. "There was one in on Sunday who drank left-handed. I didn't ask, because he didn't look like he wanted asking."

"He wanted a shirt washed," puts in a woman with a broom, from behind the bar. "I sent him to the wash-house, and he never so much as thanked me."`,
  },
  {
    text: "I thank them both and put a coin on the bar.",
    reply: `The landlord makes the coin vanish. "Come back when we're open and I'll remember more," he says.

[Ressa Vane] "He will, too, but it'll be a different story by then, so we had better go while this one's fresh." She holds the door for you.

Outside, a carter shouts at the pair of you to mind the wheels. "Some of us have work to get to!" he adds, over his shoulder.`,
  },
  {
    text: "I step back and let the cart go by, then walk on to the wash-house.",
    reply: `The wash-house is all steam and slapping linen. Three women work at the long trough, and a boy feeds the fire under the copper.

"Mind the step, it's been wet since my mother's day," says the nearest of them, without turning round.

"She says that to everyone, and she's never once mopped it," says Tilda, next along, and the third woman laughs into her elbow.

[Ressa Vane] "I told you it would be loud in here, and you said you liked loud." She pulls the door shut behind you both.`,
  },
  {
    text: "I hold my hands out to the fire. \"It's warm, at least.\"",
    reply: `"It's warm because I make it warm," the boy says, and sits up straighter beside the copper.

"Listen to him, he'll be wanting wages next," says Annis, the one who laughed. She wrings out a stocking and hangs it over his head.

Ressa unwinds her scarf and finds a dry bit of wall to lean on.`,
  },
];

const SAID = [
  "I nod to the women at the trough. \"Has he been in to fetch his shirt yet, the one who pays left-handed?\"",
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
  console.log(`\n  Strangers who speak, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${ARMS.length * SAID.length} replies, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

// Writes the replies that the story before is put over.
const narrator = app.getNarrator();
const writer = app.createConnection({ name: "Stand-in for the story before", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false }).id;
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
  app.setNarrator({ ...narrator, connectionId: writer, model: "" });
  const storyId = play.createStory(world, { title: "The wash-house", playerId: player, castIds: [ressa], scene: { place: "The ferry stairs", storyTime: "0904-03-11T10:00", weather: "Dry and cold" }, opening: "Corin and Ressa come up the ferry stairs." });
  const given = new Set<number>();
  for (const { text, reply } of BEFORE) {
    if (text) play.send(world, storyId, { text, note: "" });
    await play.settled(world, storyId);
    const m = play.getState(world, storyId).messages.findLast((m) => m.role === "narrator")!;
    play.editMessage(world, storyId, m.id, reply);
    given.add(m.id);
  }
  app.setNarrator(narrator);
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
  const replies = messages.filter((m) => m.role === "narrator" && !given.has(m.id)).map((m) => m.text);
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
app.deleteConnection(writer);

show([...out, ...counts, row("Cost, where the AI says:", bench.cost())]);
const file = join(dataDir, `faces-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, ...counts].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
