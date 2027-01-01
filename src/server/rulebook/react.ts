// What holds a Reaction spell to its trigger, the server half of the shared base in src/shared/rulebook-reactions.ts
// (docs/rulebook.md R148). Every door a spell is cast through comes past here (cast.ts), and so does the list of
// spells the screens show, so a Reaction spell is nobody's to cast on a turn of their own because a turn is theirs.
//
// A spell set off by damage is answered from the last blow that landed (blow.ts), in a fight or out of one, since
// damage is always a line the app has. One set off by a hit or by a spell being cast is offered where the app stops
// at that (answer.ts), and cast no other way while a fight is on. Outside a fight those two moments may be in the
// story's words and nowhere else, and the player says when they are.

import { notSetOff, reactionSpell } from "../../shared/rulebook-reactions.ts";
import type { Cost } from "../../shared/rulebook-turn.ts";
import { feetApart } from "../../shared/rulebook-map.ts";
import { gapOf } from "../../shared/rulebook-aloft.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { blowOn } from "./blow.ts";
import { boardNow } from "./board.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, sceneIds, standingNow } from "./full.ts";
import { cannotSee } from "./sight.ts";
import { lastingNow, turnLeftNow } from "./stance.ts";

/** How far apart two people are on the fight's map, in feet, one of them in the air or not. Undefined when there is none to say. */
export function feetNow(world: WorldDb, storyId: number, a: number, b: number): number | undefined {
  const board = boardNow(world, storyId);
  const [from, to] = board ? [standOf(board, a), standOf(board, b)] : [undefined, undefined];
  return from && to ? Math.max(feetApart(from, to), gapOf(lastingNow(world, storyId), a, b)) : undefined;
}

export interface SetOff {
  /** Why it is not cast now. Empty when something has set it off. */
  why: string;
  /** The way it is cast then: a Reaction to what has just hurt them, at one of these. */
  way?: { free: boolean; costs?: Cost[]; says: string; answers: true; at: number[] };
}

/** Whether something has set a Reaction spell off, or null for a spell that waits for nothing the app keeps. */
export function setOffNow(world: WorldDb, storyId: number, caster: { id: number; name: string }, spell: string): SetOff | null {
  const rule = reactionSpell(spell);
  if (!rule) return null;
  const turn = turnLeftNow(world, storyId, caster.id);
  if (rule.on !== "hurt") return turn ? { why: notSetOff(rule) } : null;

  const blow = blowOn(world, storyId, caster.id);
  // An attack the app stopped at is answered there and then, and is past once anything has followed it.
  if (!blow || blow.past || blow.by === caster.id) return { why: notSetOff(rule) };
  if (turn && !(blow.late ? turn.left.kept : turn.left.reaction)) return { why: `${caster.name} has used their Reaction, and ${rule.name} takes one.` };

  const events = bookEvents(world, storyId);
  const alive = (id: number): boolean => standingNow(world, storyId, id, events).state !== "dead";
  const nameOf = (id: number): string => world.getPerson(id)?.name ?? "";
  /** Why it is not cast at one of them. */
  const wrong = (id: number): string => {
    const name = nameOf(id);
    if (!sceneIds(world, storyId).includes(id)) return `${name} is not here any more.`;
    if (!alive(id)) return `${name} is dead already.`;
    const unseen = rule.sees ? cannotSee(world, storyId, caster, { id, name }) : undefined;
    if (unseen) return `${rule.name} is for a creature its caster can see: ${unseen}.`;
    const feet = rule.feet === undefined ? undefined : feetNow(world, storyId, caster.id, id);
    return feet !== undefined && feet > rule.feet! ? `${name} is ${feet} feet away, and ${rule.name} reaches ${rule.feet} feet.` : "";
  };
  if (blow.by !== null) {
    const why = wrong(blow.by);
    if (why) return { why };
  }
  // Damage typed in by hand says nothing of who dealt it: the player does, among those it can have been.
  const fight = fightNow(world, storyId);
  const side = fight?.fighters.find((f) => f.personId === caster.id)?.side;
  const others = side ? fight!.fighters.filter((f) => f.side !== side).map((f) => f.personId) : sceneIds(world, storyId).filter((id) => id !== caster.id);
  const at = blow.by !== null ? [blow.by] : others.filter((id) => wrong(id) === "");
  if (at.length === 0) return { why: notSetOff(rule) };
  // What it takes: the Reaction, and the spell slot of a turn. Damage from before their own turn began is answered with
  // the Reaction they had then, and nothing of this turn.
  const costs: Cost[] | undefined = !turn ? undefined : blow.late ? [] : ["reaction", "slot"];
  return { why: "", way: { free: false, ...(costs ? { costs } : {}), says: `${rule.name}: a Reaction to the damage ${blow.by === null ? "just taken" : `${nameOf(blow.by)} has just dealt`}.`, answers: true, at } };
}
