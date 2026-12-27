// The fight that is on, read from the story's lines for whoever is about to do
// something in it: where people stand, what their next attack gains by what
// was told the narrator, and what is left of their turn. Apart from fight.ts
// because an attack and a spell ask it, and a fight is made of those.

import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { lastingDice, lastingLean, lastingOf, type Given } from "../../shared/rulebook-lasting.ts";
import { leanOf, stanceOf, type Stance } from "../../shared/rulebook-tell.ts";
import { oneMissing, oneWhy, turnsLeft, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { ownAims, ownBeside, ownPlain } from "../../shared/rulebook-subplay.ts";
import { usesNow } from "./used.ts";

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

/** The fight that is on after these lines. */
function fightOf(lines: readonly DiceRoll[]): FightState | null {
  let fight: FightState | null = null;
  for (const l of lines) if (l.fight) fight = applyFight(fight, l.fight);
  return fight;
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
  const beside = besideLean(world, storyId, by, target, targetName, stance);
  const fight = fightOf(linesNow(world, storyId));
  const place = (id: number): number => fight?.fighters.findIndex((f) => f.personId === id) ?? -1;
  const uses = usesNow(world, storyId, by);
  const aims = uses ? ownAims(uses.cls, uses.state.on, { opening: fight?.round === 1 && !fight.again && place(target) > place(fight.turn) }) : [];
  return { better: [...told.better, ...given.better, ...beside.better, ...aims], worse: [...told.worse, ...given.worse, ...beside.worse] };
}

/** Why no attack roll has Advantage against someone now, or nothing. */
export function plainNow(world: WorldDb, storyId: number, personId: number): string {
  const uses = usesNow(world, storyId, personId);
  return uses ? ownPlain(uses.cls, uses.state.on) : "";
}

/** What a subclass of the world's own does to the attacks of others by where its holder stands: friends helped against an enemy beside them, an enemy beside them kept to them. */
function besideLean(world: WorldDb, storyId: number, by: number, target: number, targetName: string, stance: Stance): { better: string[]; worse: string[] } {
  const out = { better: [] as string[], worse: [] as string[] };
  const fight = fightOf(linesNow(world, storyId));
  const side = (id: number): string | undefined => fight?.fighters.find((f) => f.personId === id)?.side;
  if (!fight || side(by) === undefined || side(by) === side(target)) return out;
  const does = (id: number): ReturnType<typeof ownBeside> => {
    const uses = usesNow(world, storyId, id);
    return uses ? ownBeside(uses.cls, uses.state.on) : [];
  };
  for (const f of fight.fighters) {
    const near = stance.near.get(f.personId);
    if (f.personId === by || !near) continue;
    const helps = f.side === side(by) && near.has(target);
    const guards = f.side !== side(by) && f.personId !== target && near.has(by);
    if (!helps && !guards) continue;
    for (const { beside, name } of does(f.personId)) {
      if (helps && beside === "allies") out.better.push(`${name}: Advantage against ${targetName}, who is beside ${f.name}.`);
      if (guards && beside === "guards" && !does(target).some((d) => d.beside === "guards")) out.worse.push(`${name}: Disadvantage against anyone but ${f.name}.`);
    }
  }
  return out;
}

/** Whether the first round of a fight is on. */
export const openingNow = (world: WorldDb, storyId: number): boolean => fightOf(linesNow(world, storyId))?.round === 1;

export const stanceNow = (world: WorldDb, storyId: number): Stance => stanceOf(linesNow(world, storyId));

/**
 * What someone has left in the fight that is on, or null when none is, or they are not in it: then nothing is counted.
 * `before`: as it stood before that many of the newest lines, for a roll that is mended after the turn passed (menders.ts).
 */
export function turnLeftNow(
  world: WorldDb,
  storyId: number,
  personId: number,
  before = 0,
): { left: TurnLeft; mine: boolean; /** Whose turn it is that they act in, for a companion. */ holder?: { id: number; name: string } } | null {
  const lines = before > 0 ? linesNow(world, storyId).slice(0, -before) : linesNow(world, storyId);
  const fight = fightOf(lines);
  const me = fight?.fighters.find((f) => f.personId === personId);
  if (!fight || !me) return null;
  const left = turnsLeft(lines)(personId);
  // A companion acts in the turn of whoever it belongs to.
  const holder = me.of !== undefined && fight.turn === me.of ? fight.fighters.find((f) => f.personId === me.of) : undefined;
  const numb = lastingOf(lines).some((g) => g.what === "no-reaction" && g.personId === personId);
  return { left: numb ? { ...left, reaction: false } : left, mine: fight.turn === personId || holder !== undefined, ...(holder ? { holder: { id: holder.personId, name: holder.name } } : {}) };
}

/** What a line in a fight costs, for the line to carry. A UserError when the turn does not hold it. */
export function charge(world: WorldDb, storyId: number, person: { id: number; name: string }, ask: (now: NonNullable<ReturnType<typeof turnLeftNow>>) => Omit<Spends, "personId"> | { problem: string }): { spends?: Spends } {
  const now = turnLeftNow(world, storyId, person.id);
  if (!now) return {};
  const cost = ask(now);
  // Held to one of the three on their turn (Abjure Foes): where that alone is in the way, that is the reason said.
  const one = now.mine ? now.left.one : undefined;
  if ("problem" in cost) {
    const free = one && one.had.length > 0 ? ask({ ...now, left: one.plain }) : null;
    throw new UserError(`${person.name}: ${free && !("problem" in free) ? oneWhy(one!) : cost.problem}`, 409);
  }
  const two = one ? oneMissing(now.left, cost) : "";
  if (two) throw new UserError(`${person.name}: ${two}`, 409);
  return { spends: { personId: person.id, ...cost } };
}
