// The bead of a Delayed Blast Fireball that has not exploded yet, read from the story's own lines (docs/rulebook.md
// R154), and its explosion when the spell ends by itself.
//
// "When the spell ends, the bead explodes": lost to a blow, given up for another spell or held for its whole minute,
// it goes off with nobody pressing anything. While a roll of the line that ended it can still be mended, or answered
// with a Reaction, the Concentration may yet be kept, so it waits for the next line or the turn's end.

import { BEAD, beadTurns } from "../../shared/rulebook-bead.ts";
import type { AreaAt } from "../../shared/rulebook-map.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow } from "./board.ts";
import { castSpell } from "./cast.ts";
import { apart } from "./dice.ts";
import { sceneIds, standingIn } from "./full.ts";
import { castingNow } from "./hold.ts";

export interface Bead {
  personId: number;
  slot: number;
  /** How many of its caster's turns have ended since it was cast. */
  turns: number;
  /** How many it lasts. */
  most: number;
  /** Who was named as near it. */
  on: number[];
  /** Where it lies on the map the fight is on. */
  at?: AreaAt;
}

/** Every bead that has not exploded, the oldest first. A new scene or a rest leaves none: what became of it then is the narrator's. */
export function beadsNow(world: WorldDb, storyId: number): Bead[] {
  let beads: Bead[] = [];
  let turn: number | null = null;
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") {
      beads = [];
      turn = null;
      continue;
    }
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (!d) continue;
    if (d.rest) beads = beads.filter((b) => !d.rest!.people.includes(b.personId));
    // On another ground nobody says where it lies.
    if (d.board?.ground !== undefined) for (const b of beads) delete b.at;
    const c = d.cast;
    if (c?.spell === BEAD && c.how === "again") {
      const first = beads.findIndex((b) => b.personId === c.personId);
      if (first >= 0) beads.splice(first, 1);
    } else if (c?.spell === BEAD && c.concentration) {
      beads.push({ personId: c.personId, slot: c.slot, turns: 0, most: beadTurns(c.meta?.some((x) => x.id === "extended-spell") === true), on: [...new Set(c.results.map((r) => r.targetId))], ...(d.board?.area ? { at: d.board.area } : {}) });
    }
    if (d.fight?.type === "turn") for (const b of beads) if (b.personId === turn) b.turns += 1;
    if (d.fight?.type === "end" || (d.fight?.type === "leave" && d.fight.over)) turn = null;
    else if (d.fight && "turn" in d.fight && d.fight.turn !== undefined) turn = d.fight.turn;
  }
  return beads;
}

/** The bead somebody's casting of it left, the oldest when there are two. */
export const beadOf = (world: WorldDb, storyId: number, personId: number): Bead | undefined => beadsNow(world, storyId).find((b) => b.personId === personId);

/** Whoever was named as near it and still is: here, and not dead. */
export function beadNear(world: WorldDb, storyId: number, bead: Bead): number[] {
  const here = sceneIds(world, storyId);
  return bead.on.filter((id) => here.includes(id) && standingIn(world, storyId, id).standing.state !== "dead");
}

/**
 * Explodes every bead whose spell has ended. It is nobody's doing, so "Take it back" does not stop at it but goes on to
 * what ended the spell. With no map and nobody named as near it, only the player can say who is: it waits for them.
 */
export function settleBeads(world: WorldDb, storyId: number): void {
  const beads = beadsNow(world, storyId);
  for (const [i, bead] of beads.entries()) {
    const held = castingNow(world, storyId, bead.personId).holding === BEAD && !beads.slice(i + 1).some((b) => b.personId === bead.personId);
    if (held && bead.turns < bead.most) continue;
    if (!sceneIds(world, storyId).includes(bead.personId)) continue;
    if (!(bead.at && boardNow(world, storyId)) && bead.on.length === 0) continue;
    try {
      apart(() => castSpell(world, storyId, { personId: bead.personId, spell: BEAD, again: true }, { writing: false, bursts: { held } }));
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
  }
}
