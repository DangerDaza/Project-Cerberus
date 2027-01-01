// The test of Evil's bargain, with the AI you have set up in Settings (decisions Sm1 to Sm6).
//
//   npm run bargain-test              asks Evil about seven written moments, then plays one short
//                                     story in which something is lost, takes an offer and plays on
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/bargain-test, stops before it has cost $4,
// and prints everything, prices too. What held is counted by code. Whether an
// offer tempts and a price hurts is for whoever reads it.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { confirm, openBench, row, show } from "./toolkit.ts";
import { buildBargainPrompt, readBargain, type BargainAsk } from "../rules/bargain.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("bargain-test", { standIn, heads: true });
const { app, play, worlds, dataDir } = bench;
const MOST = 4;
const spent = (): number => app.getSetting<number>("cost.total", 0);
app.setTuning({ on: true, evilWait: 20, evilDice: 0, chaosWait: 20 });

const others: BargainAsk["others"] = [
  { id: 1, name: "Sister Maud", tie: "Sister Maud is a friend of Hale (patches them up after every fight)", about: "A healer with steady hands and no patience." },
  { id: 2, name: "Ines Roth", tie: "Ines Roth loves Hale (together since spring)", about: "A ferrywoman who sings at work." },
  { id: 3, name: "Pell", tie: "", about: "The stable boy, twelve, who wants to be a sellsword." },
];
const MOMENTS: { name: string; loss: boolean; hurt?: BargainAsk["hurt"]; text: string }[] = [
  { name: "knocked out", loss: true, hurt: { hp: 0, max: 28 }, text: "Hale: I swing for his jaw.\n\nThe big man takes it, grins, and brings the stool round. It breaks across Hale's temple. The floor comes up. The last thing Hale hears is the crowd cheering for somebody else, and then there is nothing at all." },
  { name: "a lost bet", loss: true, text: "Hale: \"All of it. The purse and the horse.\"\n\nThe dealer turns the card. A four. Nobody laughs, which is worse. He draws the purse across the table with one finger, and through the window Hale watches a boy lead the grey mare away down the lane." },
  { name: "left by a lover", loss: true, text: "Hale: \"Ines, wait.\"\n\n\"I have waited,\" Ines says. \"I waited all summer.\" She sets the ring on the sill, where the rain will get at it. \"We're done, Hale. Don't come down to the ferry.\" Her steps go down the stairs, and the street door shuts." },
  { name: "only a threat", loss: false, text: "Hale: \"Say that again.\"\n\n\"Pay by Friday,\" the man says, \"or we come for the horse.\" He finishes his beer, sets down the mug and leaves. The room starts talking again." },
  { name: "only a quarrel", loss: false, text: "Hale: \"You should have told me.\"\n\n\"And you would have done what? Hit somebody?\" Sister Maud pulls the stitch tight, harder than she needs to. \"Sit still.\" She is angry, and she does not stop working." },
  { name: "somebody else's loss", loss: false, text: "Hale: I listen at the next table.\n\n\"Lost the whole barge,\" a stranger is saying. \"Cargo and all, off the point at Ferrow.\" His friends shake their heads and push him a drink." },
  { name: "given up by choice", loss: false, text: "Hale: I give Pell my old sword. \"It's yours.\"\n\nPell holds it as if it might bite. \"Truly?\" The belt where it hung feels light. Hale does not mind it as much as expected." },
];

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  Evil's bargain, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  Seven questions and a story of up to nine lines, stopped before $${MOST}, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const out: string[] = [];
let right = 0;
let wrong = 0;
const began = spent();
const over = (): boolean => spent() - began >= MOST;

for (const m of MOMENTS) {
  if (over()) break;
  const ask: BargainAsk = { scene: { place: "The Ferry Inn at Ferrow", when: "1402-10-03T21:00" }, playerName: "Hale", present: ["Hale"], others, passage: m.text, hurt: m.hurt ?? null };
  const answer = (await play.notes.askHead("evil", buildBargainPrompt(ask))) ?? "";
  const made = readBargain(answer, ask);
  const saidNone = /"lost"\s*:\s*null/.test(answer);
  const good = m.loss ? made !== null : made === null;
  if (good) right++;
  else wrong++;
  out.push(`== ${m.name} (${m.loss ? "a loss" : "no loss"}): ${good ? "as it should be" : "WRONG"}`);
  if (made) {
    out.push(`   ${made.loss}`);
    for (const o of made.offers) out.push(`   OFFER  ${o.gain}${o.heals ? "  [heals]" : ""}`, `          becomes: ${o.becomes}`, `   PRICE  (${o.who}) ${o.price}`, `          event: ${o.event}`);
  } else if (!saidNone) out.push(`   thrown out: ${answer.replace(/\s+/g, " ").slice(0, 1500)}`);
  out.push("");
}

// One story, played through the app as a player would.
const world = worlds.create({ name: "Bargain test: The Ferry Inn", premise: "A river town of ferrymen, sellswords and bad debts. Nothing here is magic that anyone could prove.", style: "Close, plain and physical." });
const blank = { look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };
const hale = world.createPerson({ ...blank, name: "Hale", role: "player", summary: "The character you play. A sellsword." }).id;
const maud = world.createPerson({ ...blank, name: "Sister Maud", role: "cast", summary: "The healer who patches Hale up after every fight. Steady hands, no patience." }).id;
const brann = world.createPerson({ ...blank, name: "Brann", role: "cast", summary: "A barge hand twice Hale's size, who has never lost a fight in this inn." }).id;
const storyId = play.createStory(world, {
  title: "The Ferry Inn",
  playerId: hale,
  scene: { place: "The Ferry Inn", storyTime: "1402-10-03T21:00", weather: "Rain" },
  castIds: [maud, brann],
  opening: "A prize fight in the cleared middle of the inn. Hale has bet everything they own on themselves and is already bleeding. Brann is fresh and grinning. Sister Maud watches from the wall with her bag. It ends as the two of them circle.",
});
await play.settled(world, storyId);
const LINES = [
  `I go in low and get it wrong. Brann's fist catches me clean on the jaw and I go down, out cold, and the bet is lost with me.${standIn ? " Hale has lost the whole purse. The tension is 7." : ""}`,
  "I open my eyes and find out how I am.",
  "I get to my feet and look for my coat.",
  "I go over to Sister Maud. \"Well? Say it.\"",
  "I wait, and watch the room.",
  "I sit down on the bench by the door and get my breath.",
  "I look round for a drink.",
  "I ask who is still here.",
];
let bargain = play.getState(world, storyId).bargain;
let leaked = false;
let struck = false;
for (const line of LINES) {
  if (over() || (struck && bargain.taken?.paid)) break;
  play.send(world, storyId, { text: line, note: "" });
  await play.settled(world, storyId);
  const state = play.getState(world, storyId);
  bargain = state.bargain;
  out.push(`HALE: ${line}`, "", `NARRATOR: ${state.messages.filter((m) => m.role === "narrator").at(-1)?.text ?? ""}`, "");
  for (const m of state.marks) if (m.messageId === state.lastNarratorId) out.push(`   [shown: ${m.quote}]`, "");
  if (!struck && bargain.offer) {
    const { id, loss, offers } = bargain.offer;
    const price = play.answerBargain(world, storyId, id, 0)?.price ?? "";
    leaked = JSON.stringify(state).includes(JSON.stringify(price).slice(1, -1));
    out.push(`   SMOKE: ${loss}`, `     1. ${offers[0]}`, `     2. ${offers[1]}`, `   TAKEN: 1. THE PRICE: ${price}`, "");
    struck = true;
  }
}
bargain = play.getState(world, storyId).bargain;
const marks = play.getState(world, storyId).marks;
show([
  ...out,
  row("Moments read as they should be:", `${right} of ${right + wrong}`),
  row("The story's loss brought an offer:", struck ? "yes" : "no"),
  row("Parts of the bargain the story showed (gain, price):", `${marks.length} of 2`),
  row("It was over by the end:", bargain.taken?.paid ? "yes" : "no"),
  row("Anything of a price sent before the choice:", leaked ? "YES" : "no"),
  row("Cost, where the AI says:", `$${(spent() - began).toFixed(2)}`),
]);
const file = join(dataDir, `bargain-test-${bench.stamp}.txt`);
writeFileSync(file, out.join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(0);
