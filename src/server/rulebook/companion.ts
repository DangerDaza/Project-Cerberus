// Playing by the rule book, the Full way: the companion a subclass of the world's own gives (docs/rulebook.md R79).
//
// A companion is a person of the world. Calling one makes that person the first time, and brings the same one back
// after that; its sheet says whose it is, and light.ts works the numbers out from its holder's each time it is read.

import { companionSheet, companionsOf } from "../../shared/rulebook-companion.ts";
import type { CastEventData } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { sceneIds } from "./full.ts";
import { companionLinks, setSheet, sheetOf } from "./light.ts";

/** The companion of someone's that is in the scene, or nothing. */
export function companionNow(world: WorldDb, storyId: number, holderId: number): { personId: number; name: string; id: string } | null {
  const links = companionLinks(world);
  if (links.size === 0) return null;
  for (const personId of sceneIds(world, storyId)) {
    const link = links.get(personId);
    const person = link?.of === holderId ? world.getPerson(personId) : undefined;
    if (link && person) return { personId, name: person.name, id: link.id };
  }
  return null;
}

/** Puts someone in the scene or takes them out of it, with the line that says so, which Undo takes back. */
export function setPresent(world: WorldDb, storyId: number, person: { id: number; name: string }, present: boolean): void {
  const scene = world.currentScene(storyId)!;
  if ((world.getCastMember(scene.id, person.id)?.present ?? false) === present) return;
  const before = world.rawCastMember(scene.id, person.id);
  world.setCastMember(scene.id, person.id, present, before?.state ?? "");
  const data: CastEventData = { personId: person.id, present, before: before ? { present: before.present, state: before.state } : null, auto: false };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "cast", text: `${person.name} ${present ? "joins" : "leaves"} the scene.`, data });
}

/** One of someone's companions comes into the scene, and any other of theirs leaves it. Answers with who it is. */
export function bringCompanion(world: WorldDb, storyId: number, holder: { id: number; name: string }, id: string): { id: number; name: string } {
  const sheet = sheetOf(world, holder.id);
  const which = companionsOf(sheet).find((c) => c.id === id);
  const numbers = which && companionSheet(sheet, holder.id, id);
  if (!which || !numbers) throw new UserError(`${holder.name} has no such companion.`, 409);
  const mine = [...companionLinks(world)].filter(([, link]) => link.of === holder.id);
  const known = mine.find(([, link]) => link.id === id)?.[0];
  let person = known === undefined ? undefined : world.getPerson(known);
  if (!person) {
    person = world.createPerson({
      name: `${holder.name}'s ${which.name}`,
      role: "cast",
      summary: which.look,
      look: which.look,
      voice: "",
      sampleLines: "",
      want: "",
      refuses: "",
      notes: `Belongs with ${holder.name} and does as they say.`,
      privateNotes: `The companion ${holder.name}'s subclass gives. Its numbers follow theirs.`,
    });
    setSheet(world, person.id, numbers);
  }
  for (const [other] of mine) {
    const one = other === person.id ? undefined : world.getPerson(other);
    if (one) setPresent(world, storyId, one, false);
  }
  setPresent(world, storyId, person, true);
  return { id: person.id, name: person.name };
}
