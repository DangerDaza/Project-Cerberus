// The fight that is on, read from the story's lines for whoever is about to do
// something in it: where people stand, what their next attack gains by what
// was told the narrator, and what is left of their turn. Apart from fight.ts
// because an attack and a spell ask it, and a fight is made of those.

import { fightIn } from "../../shared/rulebook-legends.ts";
import { aKind, kindOf } from "../../shared/rulebook-kind.ts";
import { guardLean, lastingDice, lastingShuns, lastingHelp, lastingLean, lastingLess, lastingOf, type DiceFor, type Given, type SceneMark } from "../../shared/rulebook-lasting.ts";
import { inAura } from "./wards.ts";
import { shownBy } from "../../shared/rulebook-lamps.ts";
import { helpLean } from "../../shared/rulebook-help.ts";
import { takingHold } from "../../shared/rulebook-proof.ts";
import { guardWhy, leanOf, stanceOf, type Stance } from "../../shared/rulebook-tell.ts";
import { snapsOf } from "../../shared/rulebook-heads.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { limitMissing, limitWhy, missing, turnsLeft, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { DiceRoll, SceneEventData } from "../../shared/types.ts";
import { hoursBetween } from "../../shared/time.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { holding } from "../../shared/rulebook-grapple.ts";
import { ownAims, ownBeside, ownPlain } from "../../shared/rulebook-subplay.ts";
import { reshapedOf } from "../../shared/rulebook-polymorph.ts";
import { creatureNamed } from "./creatures.ts";
import { ownProof } from "./light.ts";
import { usesNow } from "./used.ts";
import { sheetIn } from "./shape.ts";
import { dodgeIdle } from "./dodge.ts";
import { traitAims } from "./tilts.ts";

/** The dice lines of the scene that is on, oldest first. */
export function linesNow(world: WorldDb, storyId: number): DiceRoll[] {
  const lines: DiceRoll[] = [];
  for (const m of world.listMessages(storyId)) {
    // A new scene ends whatever was going on in the last one.
    if (m.kind === "scene") lines.length = 0;
    if (m.kind === "dice" && m.data) lines.push(JSON.parse(m.data) as DiceRoll);
  }
  if (supposed?.world === world && supposed.storyId === storyId) lines.push(supposed.line);
  return lines;
}

let supposed: { world: WorldDb; storyId: number; line: DiceRoll } | undefined;

/** Asks something of a story as it would stand with one line more: what a Legendary Action would be worth is asked before it is taken (legends.ts). Nothing is written meanwhile. */
export function supposing<T>(world: WorldDb, storyId: number, line: DiceRoll, ask: () => T): T {
  const was = supposed;
  supposed = { world, storyId, line };
  try {
    return ask();
  } finally {
    supposed = was;
  }
}

/**
 * What the lines of the fight left on people until a turn comes round, and what a line of the story left on them by
 * the minute: that is read from every scene, since it outlasts the one it was given in.
 */
export function lastingNow(world: WorldDb, storyId: number, /** A line about to be written: what will be there once it is. */ then?: DiceRoll): Given[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const messages = world.listMessages(storyId);
  let from = 0;
  for (const [i, m] of messages.entries()) if (m.kind === "scene") from = i;
  // Of the scenes before this one only the lines that left something by the minute matter, and the rests that wore
  // it down: the others are not read at all, so a long story costs no more than its last scene. Should one of those
  // things be ended by what a line does (damage, an attack of theirs), every line is read for as long as it lasts.
  const lines: (DiceRoll | SceneMark)[] = [];
  const hours = (since: string, at?: string): number | null => hoursBetween(since, at ?? clock);
  let whole = false;
  for (const [i, m] of messages.entries()) {
    if (m.kind === "scene") {
      if (lines.length === 0) continue;
      // With the story's time as that scene began, which its own line holds.
      lines.push({ newScene: parseJson<SceneEventData>(m.data)?.start?.storyTime ?? "" });
      // With nothing left as a scene begins, nothing before it matters any more; and every line is read on only while
      // something a line's doings can end is still there.
      const still = lastingOf(lines, hours);
      if (still.length === 0) lines.length = 0;
      whole = still.some(endsByDoing);
      continue;
    }
    if (m.kind !== "dice" || !m.data) continue;
    if (i < from && !whole && !m.data.includes('"minutes"') && !m.data.includes('"lasts":true') && !m.data.includes('"rest":true') && !(lines.length > 0 && m.data.includes('"rest"'))) continue;
    const d = JSON.parse(m.data) as DiceRoll;
    if (i < from && (d.gives ?? []).some(endsByDoing)) whole = true;
    lines.push(d);
  }
  if (then) lines.push(then);
  return taking(world, lastingOf(lines, hours));
}

/**
 * What lasts, without the conditions whoever they are on has Immunity to by their own sheet, and what rides on those.
 * rules-glossary/rules-definitions/immunity: "If you have Immunity to a damage type or a condition, it doesn't
 * affect you in any way." The lines that give a condition leave it out themselves and say why (proof.ts); this is
 * for a line that did not, so that nothing the app reads counts it (docs/rulebook.md R115).
 */
const taking = (world: WorldDb, on: Given[]): Given[] => takingHold(on, proofOf(world, on));

/** The conditions that never take hold of somebody: their own sheet's, or the creature's whose shape a spell gave them (R289). */
export const proofOf = (world: WorldDb, on: readonly Given[]) => (id: number): readonly string[] => {
  const g = reshapedOf(on, id);
  return g ? (creatureNamed(g.word ?? "")?.sheet.vitals?.proof ?? []) : ownProof(world, id);
};

/** Whether something that lasts by the minute can be ended by what a later line does: then no line after it may be left unread. */
const endsByDoing = (g: Given): boolean => g.minutes !== undefined && (WARDS.has(g.what) || !!(g.hurt || g.allies || g.shows || g.fades || g.bound || g.save));
/** Those that a blow ends or that answer one: a line after them can matter however old they are. */
const WARDS: ReadonlySet<string> = new Set(["deathward", "bonded", "flames", "barbed"]);

/**
 * The d4s that something left on someone puts on an attack roll or a saving throw of theirs, rolled here: "the target
 * adds 1d4 to the attack roll or save" (Bless), "must subtract 1d4 from the attack roll or save" (Bane).
 */
export function d4sNow(world: WorldDb, storyId: number, personId: number, die: (sides: number) => number, roll: DiceFor = { kind: "save" }): { plus: number; because: string[] } {
  const on = lastingNow(world, storyId);
  const { adds, takes } = roll.kind === "check" ? { adds: [], takes: [] } : lastingDice(on, personId);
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
  for (const { source, count, sides } of lastingLess(on, personId, roll)) {
    const d = Array.from({ length: count }, () => die(sides)).reduce((a, b) => a + b, 0);
    plus -= d;
    because.push(`${source}: ${count}d${sides} less on the roll, a ${d}.`);
  }
  return { plus, because };
}

/**
 * What the next attack by someone against someone gains or loses, and why: by what was told and done in the fight.
 * `notes`: what changes nothing about the roll and is said under it all the same.
 */
export function leanNow(world: WorldDb, storyId: number, by: number, target: number, targetName: string, stance: Stance = stanceNow(world, storyId), how: "melee" | "ranged" = "melee"): { better: string[]; worse: string[]; notes: string[] } {
  const told = leanOf(stance, by, target, targetName);
  // The Dodge action is worth its Disadvantage only against an attacker they can see, and nothing to whoever is
  // Incapacitated or has a Speed of 0 (dodge.ts, docs/rulebook.md R138).
  const idle = stance.guard.has(target) ? dodgeIdle(world, storyId, { id: target, name: targetName }, by) : "";
  if (idle) told.worse = told.worse.filter((w) => w !== guardWhy(targetName));
  const lasting = lastingNow(world, storyId);
  const given = lastingLean(inAura(world, storyId, lasting), by, target, targetName);
  // spells/spell-descriptions/protection-from-evil-and-good: "Creatures of those types have Disadvantage on attack
  // rolls against the target." What kind somebody is, their sheet says; in a Beast's form, the Beast's.
  const kind = lasting.some((g) => (g.what === "guarded" || g.what === "shunned") && g.personId === target) ? kindOf(sheetIn(world, storyId, by)) : undefined;
  const guard = lastingShuns(lasting, target, kind);
  if (guard && kind) given.worse.push(guardLean(guard.source, targetName, aKind(kind)));
  const beside = besideLean(world, storyId, by, target, targetName, stance);
  const fight = fightIn(linesNow(world, storyId));
  // rules-glossary/rules-definitions/help-action: "giving Advantage to the next attack roll by one of your allies
  // against that enemy." Whoever helped is named, so the roll says whose doing it is.
  const fighter = (id: number) => fight?.fighters.find((f) => f.personId === id);
  const help = lastingHelp(lasting, by, target, (id) => fighter(id)?.side);
  if (help) given.better.push(helpLean(fighter(help.by)?.name ?? "Somebody", targetName));
  const place = (id: number): number => fight?.fighters.findIndex((f) => f.personId === id) ?? -1;
  const uses = usesNow(world, storyId, by);
  const aims = uses ? ownAims(uses.cls, uses.state.on, { opening: fight?.round === 1 && !fight.again && place(target) > place(fight.turn), holds: holding(lasting, by).some((g) => g.personId === target) }) : [];
  // What the Traits of either do to it (tilts.ts; docs/rulebook.md R240).
  const tilts = traitAims(world, storyId, by, { id: target, name: targetName }, how);
  return { better: [...told.better, ...given.better, ...beside.better, ...aims, ...tilts.better], worse: [...told.worse, ...given.worse, ...beside.worse, ...tilts.worse], notes: idle ? [idle] : [] };
}

/** Why no attack roll has Advantage against someone now, or nothing. */
export function plainNow(world: WorldDb, storyId: number, personId: number): string {
  const uses = usesNow(world, storyId, personId);
  return uses ? ownPlain(uses.cls, uses.state.on) : "";
}

/** What a subclass of the world's own does to the attacks of others by where its holder stands: friends helped against an enemy beside them, an enemy beside them kept to them. */
function besideLean(world: WorldDb, storyId: number, by: number, target: number, targetName: string, stance: Stance): { better: string[]; worse: string[] } {
  const out = { better: [] as string[], worse: [] as string[] };
  const fight = fightIn(linesNow(world, storyId));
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
export const openingNow = (world: WorldDb, storyId: number): boolean => fightIn(linesNow(world, storyId))?.round === 1;

export const stanceNow = (world: WorldDb, storyId: number): Stance => {
  const stance = stanceOf(linesNow(world, storyId));
  // Hiding is the Invisible condition, and nobody has anything of that while a Faerie Fire or its like clings to them
  // (docs/rulebook.md R245).
  if (stance.hidden.size > 0) {
    const on = lastingNow(world, storyId);
    for (const id of [...stance.hidden.keys()]) if (shownBy(on, id)) stance.hidden.delete(id);
  }
  return stance;
};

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
  const fight = fightIn(lines);
  const me = fight?.fighters.find((f) => f.personId === personId);
  if (!fight || !me) return null;
  const left = turnsLeft(lines, proofOf(world, lastingNow(world, storyId)), (id) => traitOf(sheetIn(world, storyId, id), "reactive") !== undefined)(personId);
  // A companion acts in the turn of whoever it belongs to.
  const holder = me.of !== undefined && fight.turn === me.of ? fight.fighters.find((f) => f.personId === me.of) : undefined;
  const numb = lastingOf(lines).some((g) => g.what === "no-reaction" && g.personId === personId);
  const extra = numb ? 0 : snapsOf(sheetIn(world, storyId, personId), lastingOf(lines), personId) - (left.parted ?? 0);
  return { left: numb ? { ...left, reaction: false } : extra > 0 ? { ...left, extra } : left, mine: fight.turn === personId || holder !== undefined, ...(holder ? { holder: { id: holder.personId, name: holder.name } } : {}) };
}

/** What something plain takes of a turn, an action or a Bonus Action, for the line to carry. A UserError when the turn does not hold it. */
export const pay = (world: WorldDb, storyId: number, person: { id: number; name: string }, takes: "action" | "bonus", more: Omit<Spends, "personId" | "costs"> = {}, otherwise = ""): { spends?: Spends } =>
  charge(world, storyId, person, ({ left, mine }) => {
    const problem = missing(left, mine, [takes]);
    return problem ? { problem: !mine && otherwise ? otherwise : problem } : { costs: [takes], ...more };
  });

/** What a line in a fight costs, for the line to carry. A UserError when the turn does not hold it. */
export function charge(world: WorldDb, storyId: number, person: { id: number; name: string }, ask: (now: NonNullable<ReturnType<typeof turnLeftNow>>) => Omit<Spends, "personId"> | { problem: string }): { spends?: Spends } {
  const now = turnLeftNow(world, storyId, person.id);
  if (!now) return {};
  const cost = ask(now);
  // A limit on their turn (Abjure Foes, Slow): where that alone is in the way, that is the reason said.
  if ("problem" in cost) {
    const limit = now.mine ? limitWhy(now.left, (left) => !("problem" in ask({ ...now, left }))) : "";
    throw new UserError(`${person.name}: ${limit || cost.problem}`, 409);
  }
  const two = now.mine ? limitMissing(now.left, cost) : "";
  if (two) throw new UserError(`${person.name}: ${two}`, 409);
  return { spends: { personId: person.id, ...cost } };
}
