// The fight that is on, read from the story's lines for whoever is about to do
// something in it: where people stand, what their next attack gains by what
// was told the narrator, and what is left of their turn. Apart from fight.ts
// because an attack and a spell ask it, and a fight is made of those.

import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { lastingDice, lastingLean, lastingOf, type Given } from "../../shared/rulebook-lasting.ts";
import { leanOf, stanceOf, type Stance } from "../../shared/rulebook-tell.ts";
import { turnsLeft, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

/** The dice lines of the scene that is on, oldest first. */
export function linesNow(world: WorldDb, storyId: number): DiceRoll[] {
  const lines: DiceRoll[] = [];
  for (const m of world.listMessages(storyId)) {
    // A new scene ends whatever was going on in the last one.
    if (m.kind === "scene") lines.length = 0;
    if (m.kind === "dice" && m.data) lines.push(JSON.parse(m.data) as DiceRoll);
  }
  return lines;
}

/** What the lines of the fight left on people until a turn comes round. */
export const lastingNow = (world: WorldDb, storyId: number): Given[] => lastingOf(linesNow(world, storyId));

/**
 * The d4s that something left on someone puts on an attack roll or a saving throw of theirs, rolled here: "the target
 * adds 1d4 to the attack roll or save" (Bless), "must subtract 1d4 from the attack roll or save" (Bane).
 */
export function d4sNow(world: WorldDb, storyId: number, personId: number, die: (sides: number) => number): { plus: number; because: string[] } {
  const { adds, takes } = lastingDice(lastingNow(world, storyId), personId);
  let plus = 0;
  const because: string[] = [];
  for (const name of adds) {
    const d = die(4);
    plus += d;
    because.push(`${name}: 1d4 more on the roll, a ${d}.`);
  }
  for (const name of takes) {
    const d = die(4);
    plus -= d;
    because.push(`${name}: 1d4 less on the roll, a ${d}.`);
  }
  return { plus, because };
}

/** What the next attack by someone against someone gains or loses, and why: by what was told and done in the fight. */
export function leanNow(world: WorldDb, storyId: number, by: number, target: number, targetName: string, stance: Stance = stanceNow(world, storyId)): { better: string[]; worse: string[] } {
  const told = leanOf(stance, by, target, targetName);
  const given = lastingLean(lastingNow(world, storyId), by, target, targetName);
  return { better: [...told.better, ...given.better], worse: [...told.worse, ...given.worse] };
}

export const stanceNow = (world: WorldDb, storyId: number): Stance => stanceOf(linesNow(world, storyId));

/** What someone has left in the fight that is on, or null when none is, or they are not in it: then nothing is counted. */
export function turnLeftNow(world: WorldDb, storyId: number, personId: number): { left: TurnLeft; mine: boolean } | null {
  const lines = linesNow(world, storyId);
  let fight: FightState | null = null;
  for (const l of lines) if (l.fight) fight = applyFight(fight, l.fight);
  if (!fight || !fight.fighters.some((f) => f.personId === personId)) return null;
  const left = turnsLeft(lines)(personId);
  const numb = lastingOf(lines).some((g) => g.what === "no-reaction" && g.personId === personId);
  return { left: numb ? { ...left, reaction: false } : left, mine: fight.turn === personId };
}

/** What a line in a fight costs, for the line to carry. A UserError when the turn does not hold it. */
export function charge(world: WorldDb, storyId: number, person: { id: number; name: string }, ask: (now: { left: TurnLeft; mine: boolean }) => Omit<Spends, "personId"> | { problem: string }): { spends?: Spends } {
  const now = turnLeftNow(world, storyId, person.id);
  if (!now) return {};
  const cost = ask(now);
  if ("problem" in cost) throw new UserError(`${person.name}: ${cost.problem}`, 409);
  return { spends: { personId: person.id, ...cost } };
}
