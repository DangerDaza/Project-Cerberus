// Whether places a story makes up are kept as they should be (docs/decisions.md We17 to We20), with the AI you have set
// up in Settings.
//
//   npm run newplaces-test            five written replies whose places have a known answer, and then four turns the
//                                     narrator writes itself, with the places it left behind for you to read
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//
// It plays in its own folder, data/newplaces-test.

import "../quiet.ts";

import { writeFileSync } from "node:fs";
import { join } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, row, show } from "./toolkit.ts";
import { upFrom } from "../db/places.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { allBonds } from "../links/bonds.ts";

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const bench = openBench("newplaces-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setSetting("newcomers.on", false);
if (!bench.narrator) {
  console.error("\n  No AI is set up yet.\n");
  bench.close(1);
}
if (!standIn) {
  console.log(`\n  Places a story makes up, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  Nine replies to read and four to write, in its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

const blank = { look: "", want: "", refuses: "", notes: "", privateNotes: "", voice: "", sampleLines: "" };
function town(name: string): { world: WorldDb; player: number; odile: number; hesk: number } {
  const world = worlds.create({ name, premise: "A cold coast of fishing towns and bad roads. New streets, taverns and villages are invented freely, with names.", style: "Two short, plain paragraphs." });
  world.createPlace({ name: "Wrackham", description: "A fishing town under a hill, smelling of tar.", size: "city" });
  return {
    world,
    player: world.createPerson({ ...blank, name: "Corin", role: "player", summary: "The character you play. New in Wrackham." }).id,
    odile: world.createPerson({ ...blank, name: "Odile Marsh", role: "cast", summary: "Corin's friend, a clerk who knows the town." }).id,
    hesk: world.createPerson({ ...blank, name: "Hesk Tarn", role: "cast", summary: "A heavy, patient woman of fifty." }).id,
  };
}

const placesOf = (world: WorldDb): string[] => {
  const all = world.allPlaces();
  const byId = new Map(all.map((p) => [p.id, p]));
  return all.map((p) => `${[...upFrom(byId, p.id).map((x) => `${x.name}${x.size ? ` (${x.size})` : ""}`), "the world"].join(" > ")}: ${p.description || "(nothing written)"}`);
};
const linksTo = (world: WorldDb): string[] => allBonds(world).filter((b) => b.to.kind === "place").map((b) => `${b.from.name}, ${b.kind || b.type}: ${b.to.name}`);
const out: string[] = [];
let problems = 0;
function check(label: string, right: boolean): void {
  if (!right) problems++;
  out.push(row(label, right ? "right" : "WRONG"));
}

// The written story. A scripted stand-in only reads plain sentences of the player, so those are there for it alone.
const WRITTEN: { say: string; plain: string; reply: string }[] = [
  {
    say: "\"Where can we get out of this rain?\"",
    plain: "There is a place called The Crooked Lantern.",
    reply: "Odile pulls you into an alley, where the gutters are running over.\n\n[Odile Marsh] \"The Crooked Lantern is two streets up, and Hesk keeps a fire there even in summer.\" She wrings out a sleeve and sets off without waiting.",
  },
  {
    say: "I follow her there and go in.",
    plain: "We are at The Crooked Lantern, a low tavern with a green door inside Wrackham. Hesk Tarn lives at The Crooked Lantern.",
    reply: "The Crooked Lantern is a low tavern with a green door, and it is warm inside. Hesk Tarn bought the place with her own money twenty years ago, and she is behind the bar now, drying a jug.\n\n[Hesk Tarn] \"Sit where it's dry. The back room leaks.\"",
  },
  {
    say: "\"Where does the eel come from?\"",
    plain: "There is a place called Port Sollen.",
    reply: "[Hesk Tarn] \"Port Sollen, two days north by cart, and it's the only thing that town does well.\" She sets a bowl in front of you.\n\nOdile says her grandmother used to talk of Ysmere, a drowned city nobody believes in.",
  },
  {
    say: "I eat and look around the Lantern.",
    plain: "We are at The Lantern.",
    reply: "The Lantern has filled up since you sat down. Two fishermen argue over a card, and the window by the stairs has steamed over.\n\n[Odile Marsh] \"You've got eel on your chin,\" she says.",
  },
  {
    say: "\"Has anyone here been up north lately?\"",
    plain: "There is a place called Port Sollen.",
    reply: "One of the fishermen looks up. \"I was in Port Sollen on Sunday, and they've shut the harbour,\" he says.\n\nHesk stops drying the jug.",
  },
];

const notes = app.getNoteTaker();
const narrator = app.getNarrator();
const reader = { ...notes, enabled: true, connectionId: notes.connectionId ?? narrator.connectionId, model: notes.connectionId === null ? notes.model || narrator.model : notes.model };
// Writes the replies that the written story is put over.
const writer = app.createConnection({ name: "Stand-in for the written story", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false }).id;

{
  const { world, player, odile, hesk } = town("Marrow Coast, written");
  app.setNarrator({ ...narrator, connectionId: writer, model: "" });
  const storyId = play.createStory(world, { title: "Rain", playerId: player, castIds: [odile, hesk], scene: { place: "The quay, Wrackham", storyTime: "0904-03-11T18:00", weather: "Heavy rain" }, opening: "Corin and Odile stand on the quay at Wrackham in the rain." });
  await play.settled(world, storyId);
  const after: string[][] = [];
  for (const { say, plain, reply } of WRITTEN) {
    app.setNoteTaker({ ...reader, enabled: false });
    play.send(world, storyId, { text: standIn ? `${plain} ${say}` : say, note: "" });
    await play.settled(world, storyId);
    app.setNoteTaker(reader);
    play.editMessage(world, storyId, play.getState(world, storyId).messages.findLast((m) => m.role === "narrator")!.id, reply);
    await play.settled(world, storyId);
    after.push(world.allPlaces().map((p) => p.name));
  }
  const all = world.allPlaces();
  const named = (n: string) => all.find((p) => p.name.toLowerCase().replace(/^the /, "") === n);
  const lantern = named("crooked lantern");
  const sollen = named("port sollen");
  out.push("==== The written story", "");
  check("A tavern only spoken of once is not kept yet", after[0]!.length === 1);
  check("It is kept when the scene is there", after[1]!.some((n) => /crooked lantern/i.test(n)));
  check("It is inside the town", lantern?.part === "Wrackham");
  check("It has a description", (lantern?.description ?? "") !== "");
  check("Hesk is linked to it", allBonds(world).some((b) => b.from.name === "Hesk Tarn" && b.to.kind === "place" && b.to.id === lantern?.id));
  check("\"The Lantern\" is no second place", all.filter((p) => /lantern/i.test(p.name)).length === 1);
  check("Port Sollen is not kept the first time", !after[2]!.some((n) => /sollen/i.test(n)));
  check("It is kept the second time", sollen !== undefined);
  check("It is not inside Wrackham", sollen !== undefined && sollen.part !== "Wrackham");
  check("Nothing else was kept", all.every((p) => ["Wrackham", lantern?.name, sollen?.name].includes(p.name)));
  out.push("", ...placesOf(world), "", ...linksTo(world), "", row("Cost so far, where the AI says:", bench.cost()), "");
}

{
  const { world, player, odile } = town("Marrow Coast, played");
  app.setNarrator(narrator);
  app.setNoteTaker(reader);
  const storyId = play.createStory(world, { title: "A room", playerId: player, castIds: [odile], scene: { place: "The quay, Wrackham", storyTime: "0904-03-11T18:00", weather: "Dry and cold" }, opening: "Corin and Odile stand on the quay at Wrackham as the lamps are lit." });
  await play.settled(world, storyId);
  out.push("==== The story the narrator wrote", "");
  for (const text of ["\"I need a bed for the night. Take me to the best inn you know.\" I follow her there and go in.", "I ask the landlord for a room, and where he buys his fish.", "\"And who lives next door?\" I look out of the window.", "We leave and walk to the nearest temple, and go inside."]) {
    play.send(world, storyId, { text, note: "" });
    await play.settled(world, storyId);
    const m = play.getState(world, storyId).messages.findLast((x) => x.role === "narrator")!;
    if (m.variant?.status === "failed") problems++;
    out.push(`PLAYER: ${text}`, "", `NARRATOR: ${m.text}`, "", `  Places now: ${world.allPlaces().map((p) => p.name).join(", ")}`, "");
  }
  out.push(...placesOf(world), "", ...linksTo(world), "");
}
app.deleteConnection(writer);

out.push(row("Problems:", String(problems)), row("Cost, where the AI says:", bench.cost()));
show(out);
const file = join(dataDir, `newplaces-test-${bench.stamp}.txt`);
writeFileSync(file, out.join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(problems > 0 ? 1 : 0);
