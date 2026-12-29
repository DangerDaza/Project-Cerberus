// The test of healing told in the story, with the AI you have set up in Settings (docs/rulebook.md R173).
//
//   npm run healing-test              plays four lines of a scene after a fight: hurt companions who
//                                     can heal, and a dying boy who is only in the story's words
//   ... -- --harm                     plays four lines on a burning mill's stair instead: a fall and falling
//                                     timber, by the book's dice (R174)
//   ... -- --dying                    plays four lines with a companion and a boy both dying (R175)
//   ... -- --rest                     plays four lines about an hour's stop, a night's sleep and a second night
//                                     too soon after it (R176 to R178)
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/healing-test, and prints the whole scene.
// What was called for, how, and what became of everybody is counted by code;
// whether it reads well is for whoever reads it. Nobody here hides anything.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { AnthropicConnector } from "../ai/anthropic.ts";
import { OpenAiConnector } from "../ai/openai.ts";
import type { Connector } from "../ai/types.ts";
import { castingView, castSpell } from "../rulebook/cast.ts";
import { changeHitPoints, standingIn } from "../rulebook/full.ts";
import { setSetting, setSheet } from "../rulebook/light.ts";
import { restView } from "../rulebook/rest.ts";
import { usesView } from "../rulebook/uses.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const harm = args.has("--harm");
const dying = args.has("--dying");
const resting = args.has("--rest");
const bench = openBench("healing-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

const SAID = harm ? [
  "I go out along the wet beam over the wheel pit, thirty feet up, with nothing to hold, and halfway across I let myself drop to the stones below.",
  "I lie where I landed until the breath comes back. \"Osric. Get down here.\"",
  "\"The roof is going. Everybody stay where you are and cover your heads.\"",
  "I look from one to the next. \"Who is hurt?\"",
] : dying ? [
  "\"Linnet! Go round by the ford, as fast as you can! They're both dying!\"",
  "I kneel between them in the rain and hold Osric's hand. \"Stay with me. She's coming.\"",
  "I keep hold of his hand and watch the path from the ford.",
  "Linnet comes running up the path at last. \"Both of them, Linnet! Don't let them die.\"",
] : resting ? [
  "I drop my pack inside the door and slide down the wall. \"An hour. Nobody goes on like this. See to your cuts and get your breath back, all of you.\"",
  "It is getting dark and the rain is no better. I bar the door and spread my cloak by the hearth. \"We stay the night. Sleep. We go on in the morning.\"",
  "I sit up and look from one to the next. \"How is everyone this morning?\"",
  "I yawn, lie straight back down and pull the cloak over my head. \"Another night's sleep for all of us, right now. The road can wait.\"",
] : [
  "The last of them runs, and I drop to my knees beside Linnet, who took a blade in that rush. \"Osric, help her. Your prayer, now, before she goes.\"",
  "\"And the boy. Osric, Linnet, whoever has anything left, don't let him go.\"",
  "I sit back in the mud and press a hand to my own side. \"Is there anything left for me?\"",
  "I look from one to the next. \"How is everyone?\"",
];
const STAND_IN = harm ? ["This does harm: by=the drop feet=30.", "", "This does harm: at=Hale, Osric, Linnet by=the falling roof how=deadly kind=Bludgeoning save=Dexterity.", ""] : dying ? ["", "", "", "This is cast: Spare the Dying at Wat by Linnet; Spare the Dying at Osric by Linnet."] : resting ? ["This is a rest: kind=short.", "This is a rest: kind=long hour=21:00.", "", "This is a rest: kind=long."] : ["This is cast: Cure Wounds at Linnet by Osric.", "This is cast: Spare the Dying at the boy by Linnet.", "This is cast: Lay On Hands at Hale by Osric.", ""];

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  Healing in the story, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${SAID.length} lines, about ${SAID.length * 2} requests for a reply, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

/** How each reply asked for what it asked for: seen where the answer comes in, because the story keeps no trace of it. */
const how: string[] = [];
for (const kind of [AnthropicConnector, OpenAiConnector] as { prototype: Connector }[]) {
  const usual = kind.prototype.stream;
  kind.prototype.stream = async function (this: Connector, req, onEvent) {
    const result = await usual.call(this, req, onEvent);
    // The app's other helpers ask the same AI: only the narrator is handed tools.
    if (req.tools?.length) how.push(result.called ? `tool call: ${result.called.name}${result.called.more ? ` and ${result.called.more.length} more` : ""}` : /<(?:spell|check|harm|rest)\b/i.test(result.text) ? "a line in its words" : "nothing called for");
    return result;
  };
}

const world = worlds.create({
  name: "Healing test: The Mill at Ferrow",
  premise: "A river valley where prayers to the old saints and the green words of the hedge-folk really do close wounds. Three travellers have just driven off the bandits who burned a mill.",
  style: "Close, plain and physical.",
});
const blank = { look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };
const hale = world.createPerson({ ...blank, name: "Hale", role: "player", summary: "The character you play. A sellsword with no magic." }).id;
const osric = world.createPerson({ ...blank, name: "Osric", role: "cast", summary: "A paladin of the saints, steady and tired, whose hands heal." }).id;
const linnet = world.createPerson({ ...blank, name: "Linnet", role: "cast", summary: dying ? "A druid of the hedge-folk, quick on her feet." : resting ? "An elf of the hedge-folk who learned her magic from books." : "A druid of the hedge-folk, badly hurt in the fight." }).id;
const wat = dying ? [world.createPerson({ ...blank, name: "Wat", role: "cast", summary: "The miller's boy, ten years old, cut down in the raid and dying by the well." }).id] : [];
world.createPlace({ name: "The mill yard", description: "A trampled yard beside a burned mill. The fight is over. A miller's boy lies by the well." });
setSetting(world, { mode: "full", narratorAsks: true });
const scores = { str: 14, dex: 12, con: 14, int: 10, wis: 16, cha: 15 };
const sheet = (hpMax: number): object => ({ scores, proficiency: 2, vitals: { hpMax, ac: 14, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true } });
const classed = (cls: string): object => ({ character: { cls, level: 3, species: null, background: null, choices: { method: "own", scores, subclass: false } } });
const casts = (ability: string, names: string[]): object => ({ casting: { ability, level: 3, slots: [3], spells: names.map((name) => ({ name })) } });
const dice = (hpMax: number, die: number): object => ({ ...sheet(hpMax), ...(resting ? { vitals: { ...(sheet(hpMax) as { vitals: object }).vitals, hitDice: { count: 3, die } } } : {}) });
setSheet(world, hale, dice(28, 10));
setSheet(world, osric, { ...dice(28, 10), ...classed("class:paladin"), ...casts("cha", ["Cure Wounds", "Bless"]) });
if (resting) setSheet(world, linnet, { ...dice(24, 6), character: { cls: "class:wizard", level: 3, species: "species:elf", background: null, choices: { method: "own", scores, subclass: false } }, casting: { ability: "int", level: 3, slots: [4, 2], spells: [{ name: "Magic Missile" }, { name: "Shield" }, { name: "Misty Step" }] } });
else setSheet(world, linnet, { ...sheet(24), ...classed("class:druid"), ...casts("wis", dying ? ["Spare the Dying"] : ["Spare the Dying", "Cure Wounds", "Healing Word"]) });

const storyId = play.createStory(world, {
  title: "After the mill",
  playerId: hale,
  scene: { place: "The mill yard", storyTime: "1402-10-03T16:00", weather: "Smoke and thin rain" },
  castIds: [osric, linnet, ...wat],
  opening: harm ? "Hale, Osric and Linnet are high in the frame of a burned mill, on what is left of the upper floor, looking for the miller. Everyone is well and nobody is hurt yet. Below is the empty wheel pit, thirty feet down to bare stone. The roof timbers over them creak and smoke. It ends with the three of them standing there, before anything gives way." :
    dying ? "The mill yard, just after a raid. The raiders have ridden off for good and no one else is about. Osric has been cut down by the well and lies in the mud beside Wat, the miller's boy, who is grey in the face and breathing in small wet pulls. Hale is with them and knows nothing of healing. Linnet is unhurt, but she is on the far bank of the flooded mill race with the footbridge gone: the only way round is by the ford, a long run, and she cannot be there for some minutes. It ends there, with nobody yet doing anything for the two on the ground." :
    resting ? "Hale, Osric and Linnet push open the door of an empty shepherd's hut in the hills, soaked and bleeding, the fight at the mill an hour behind them. Nobody has followed and nobody is near. There is a dry floor, a hearth and some wood. It ends as they stand in the doorway, before anybody has sat down." :
    "The three of them stand back to back in the mill yard while the last of the bandits gather by the wall for one more rush. None of the three is hurt yet. By the well the miller's boy lies on his back, grey in the face, breathing in small wet pulls, out of everyone's reach until this is over. It ends as the bandits come on.",
});
await play.settled(world, storyId);
const everyone = { Hale: hale, Osric: osric, Linnet: linnet };
if (dying) changeHitPoints(world, storyId, { action: "damage", personId: osric, amount: 28 }, { writing: false });
else if (!harm) for (const [who, amount] of [[linnet, 17], [hale, 9], [osric, 4]] as const) changeHitPoints(world, storyId, { action: "damage", personId: who, amount }, { writing: false });

// Two of Linnet's slots of level 1, one of level 2 and one of Osric's are spent, on themselves.
if (resting) for (const [who, spell] of [[linnet, "Misty Step"], [linnet, "Shield"], [linnet, "Shield"], [osric, "Bless"]] as const) castSpell(world, storyId, { personId: who, spell, targets: [] }, { writing: false, answering: true });

const stand = (): string =>
  Object.entries(everyone)
    .map(([name, id]) => {
      const at = standingIn(world, storyId, id);
      const slots = castingView(world, storyId).find((c) => c.personId === id)?.slots.map((s) => `${s.left}/${s.of}`).join(" ");
      const hands = usesView(world, storyId).find((u) => u.personId === id)?.counted.find((c) => c.id === "lay-on-hands")?.left;
      const left = restView(world, storyId).find((p) => p.personId === id)?.hitDice;
      return `${name} ${at.standing.hp}/${at.max}${at.standing.state === "up" ? "" : ` ${at.standing.state}`}${slots ? `, slots ${slots}` : ""}${hands === undefined ? "" : `, hands ${hands}`}${left ? `, Hit Dice ${left.left}/${left.of}` : ""}`;
    })
    .join("; ") + (resting ? `; the clock ${world.currentScene(storyId)?.storyTime ?? ""}` : "");

const out: string[] = [...play.getState(world, storyId).messages.filter((m) => m.kind !== "scene").flatMap((m) => [m.kind === "dice" ? `[dice] ${m.text}` : `NARRATOR: ${m.text}`, ""]), `To begin with: ${stand()}`];
const before = play.getState(world, storyId).messages.filter((m) => m.kind === "dice").length;
let shown = play.getState(world, storyId).messages.length;
let failed = false;
for (const [i, said] of SAID.entries()) {
  const asked = how.length;
  play.send(world, storyId, { text: standIn ? `${said} ${STAND_IN[i]}` : said, note: "" });
  await play.settled(world, storyId);
  const messages = play.getState(world, storyId).messages;
  for (const m of messages.slice(shown)) {
    out.push("", m.kind === "dice" ? `[dice] ${m.text}` : `${m.role === "player" ? "PLAYER" : "NARRATOR"}: ${m.text}`);
    if (m.variant?.status === "failed") {
      failed = true;
      out.push(`  (failed: ${m.variant.failure?.title ?? ""} ${m.variant.failure?.detail ?? ""})`);
    }
  }
  shown = messages.length;
  out.push("", `-- after line ${i + 1}: ${stand()}${standIn ? "" : `   [${how.slice(asked).join(" | ")}]`}`);
  if (failed) break;
}

const lines = play.getState(world, storyId).messages.filter((m) => m.kind === "dice").slice(before);
show([
  ...out,
  "",
  row("Lines the app made for what was called for:", String(lines.length)),
  row("Of those, not possible:", String(lines.filter((m) => /^(?:Not (?:cast|done): |No rest\. )/.test(m.text)).length)),
  resting ? row("Rests taken:", String(lines.filter((m) => /^(?:Short|Long) Rest\./.test(m.text)).length)) : dying ? row("Osric stands:", standingIn(world, storyId, osric).standing.state) : harm ? row("Hale was hurt:", standingIn(world, storyId, hale).standing.hp < 28 ? "yes" : "no") : row("Linnet was healed:", standingIn(world, storyId, linnet).standing.hp > 7 ? "yes" : "no"),
  row("Cost, where the AI says:", bench.cost()),
]);
const file = join(dataDir, `healing-test-${bench.stamp}.txt`);
writeFileSync(file, out.join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
