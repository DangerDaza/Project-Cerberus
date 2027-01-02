// What somebody lets fall, and how it comes back to their hand, in the story as it is now (src/shared/rulebook-drops.ts,
// docs/rulebook.md R280). It is kept by the line that had them drop it, so Undo puts it back where it was.

import { attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { dropsSays, droppedGiven, droppedOf, lostWhy, nearDrop, wieldedNow } from "../../shared/rulebook-drops.ts";
import { inHand, lampNamed } from "../../shared/rulebook-lamps.ts";
import { limpIn, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { fightNow } from "./fight.ts";
import { lampTurned } from "./lamps.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow } from "./stance.ts";

interface Who {
  id: number;
  name: string;
}

const standsAt = (world: WorldDb, storyId: number, personId: number): Stand | undefined => {
  const board = boardNow(world, storyId);
  return board ? standOf(board, personId) : undefined;
};

/** What somebody struck with or picked up since the fight began, the last one first, or since they let go of all they held. */
function struckNow(world: WorldDb, storyId: number, personId: number): { struck: string[]; bare: boolean } {
  const struck: string[] = [];
  for (const l of [...linesNow(world, storyId)].reverse()) {
    if (l.attack?.personId === personId) struck.push(l.attack.name);
    struck.push(...(l.lifts ?? []).flatMap((x) => (x.what === "dropped" && x.personId === personId && x.word !== undefined ? [x.word] : [])));
    if (l.gives?.some((g) => g.what === "dropped" && g.personId === personId)) return { struck, bare: true };
    if (l.fight?.type === "start") break;
  }
  return { struck, bare: false };
}

/**
 * "drop whatever it is holding": what it leaves and ends, and what the line says of it. In a fight alone, where it
 * matters whether a hand is empty. A shield stays on the arm it is strapped to, and nobody they hold on to is a thing.
 */
export function dropsNow(world: WorldDb, storyId: number, who: Who, by: number): { gives: Given[]; lifts: Lift[]; says: string } {
  const out = { gives: [] as Given[], lifts: [] as Lift[], says: "" };
  if (!fightNow(world, storyId)) return out;
  const on = lastingNow(world, storyId);
  const at = standsAt(world, storyId, who.id);
  const things: string[] = [];
  const { struck, bare } = struckNow(world, storyId, who.id);
  for (const weapon of wieldedNow(attacksOf(sheetIn(world, storyId, who.id)), struck, droppedOf(on, who.id).map((g) => g.word!), bare)) {
    out.gives.push(droppedGiven(who, by, weapon, at));
    things.push(`their ${weapon}`);
  }
  for (const g of inHand(on, who.id)) {
    const lamp = lampNamed(g.source);
    if (!lamp) continue;
    const turned = lampTurned(world, storyId, who, { name: lamp.name, from: g.word === "low" ? "low" : "up", to: "down" });
    out.gives.push(...turned.gives);
    out.lifts.push(...turned.lifts);
    things.push(lamp.the.replace(/^the /, "their lit "));
  }
  out.says = dropsSays(who.name, things);
  return out;
}

/**
 * What a line that is about to be written has somebody let go of: whoever it leaves Unconscious.
 * rules-glossary/rules-definitions/unconscious-condition: "You have the Incapacitated and Prone conditions, and you drop
 * whatever you're holding." The dead are left as they are.
 */
export function limpDrops(world: WorldDb, storyId: number, line: DiceRoll): { gives: Given[]; lifts: Lift[]; says: string[] } {
  const all = limpIn(line).flatMap((id) => {
    const person = world.getPerson(id);
    return person ? [dropsNow(world, storyId, person, id)] : [];
  });
  return { gives: all.flatMap((d) => d.gives), lifts: all.flatMap((d) => d.lifts), says: all.flatMap((d) => (d.says ? [d.says] : [])) };
}

/** Why an attack waits for a weapon that lies out of reach, or nothing (`lostWhy`). */
export const lostNow = (world: WorldDb, storyId: number, on: readonly Given[], personId: number, attack: Pick<Attack, "name">, own = true): string =>
  droppedOf(on, personId).length === 0 ? "" : lostWhy(on, personId, attack, standsAt(world, storyId, personId), own);

/** What of theirs lies on the ground, and whether it is within their reach. */
export function fallenNow(world: WorldDb, storyId: number, personId: number): { weapon: string; near: boolean }[] {
  const fallen = droppedOf(lastingNow(world, storyId), personId);
  if (fallen.length === 0) return [];
  const me = standsAt(world, storyId, personId);
  return fallen.map((g) => ({ weapon: g.word!, near: nearDrop(g, me) }));
}
