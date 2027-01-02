// The traps of a dungeon by the rule book (docs/decisions.md Du12): who notices one, whom it hurts as it goes off,
// how it is made safe, and looking for more of them.
//
// Nobody is asked for anything here and no AI takes part: the app compares, rolls and writes. What a trap is, and how
// hard it is to see and to survive, is in TRAP_RULES (src/shared/dungeon.ts).

import { isKnown, isLive, placeAt, placesBeside, roomAt, TRAP_RULES, type Box, type DungeonDeed, type DungeonTrap } from "../../shared/dungeon.ts";

import type { Ability } from "../../shared/rulebook.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { levelOf } from "../../shared/rulebook-encounter.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { Ground, Square } from "../../shared/rulebook-map.ts";
import { planCheck, type CheckInput } from "../../shared/rulebook-play.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { rollCheckNow, standingIn } from "../rulebook/full.ts";
import { harmSaved } from "../rulebook/harm.ts";
import { rollLean } from "../rulebook/lean.ts";
import { bookDice, countedConditions, sheetOf } from "../rulebook/light.ts";
import { keptOff, keptOffWhy } from "../rulebook/proof.ts";
import { sheetIn } from "../rulebook/shape.ts";
import { isUp, type Visit } from "./visit.ts";

type Write = (deed: DungeonDeed, text: string) => unknown;

/** How far somebody who looks for traps sees past the place they are in, in squares. */
const LOOKS = 4;
/** What a look round is rolled against. */
const SEARCH_DC = 15;
const THIEVES = "thieves-tools";

/** The player's character and everyone who came along and is still with them, the dead left out. */
function partyHere(world: WorldDb, storyId: number, v: Visit): number[] {
  const here = new Set(world.listCast(world.currentScene(storyId)!.id).filter((c) => c.present).map((c) => c.personId));
  return [world.getStory(storyId)!.player_id, ...v.run.party].filter((id) => here.has(id) && world.getPerson(id) && standingIn(world, storyId, id).standing.state !== "dead");
}

/** What somebody has with a skill without rolling: "10 plus the creature's Wisdom (Perception) check bonus", and 5 more or less with Advantage or Disadvantage (rules-glossary/rules-definitions/passive-perception). */
function passive(world: WorldDb, storyId: number, personId: number, ability: Ability, skill: CheckInput["skill"], tool: NonNullable<CheckInput["tool"]> = ""): number {
  const names = countedConditions(world, storyId, personId).map((c) => c.name);
  const input = { kind: "check" as const, ability, skill, tool, advantage: false, disadvantage: false, needsSight: true, needsHearing: false, fearOutOfSight: false };
  const plan = planCheck(sheetIn(world, storyId, personId), conditionsFor(names, standingIn(world, storyId, personId).standing), { ...input, lean: rollLean(world, storyId, personId, input) });
  if (plan.fails) return 0;
  return 10 + plan.modifier + plan.proficiency + plan.extra - plan.penalty + (plan.mode === "advantage" ? 5 : plan.mode === "disadvantage" ? -5 : 0);
}

const toolFor = (world: WorldDb, storyId: number, id: number): typeof THIEVES | "" => (sheetIn(world, storyId, id).tools.includes(THIEVES) ? THIEVES : "");

/** Whoever of these is best at it. Whoever comes first stays first where two are as good. */
function best(ids: readonly number[], worth: (id: number) => number): { id: number; worth: number } | null {
  return ids.map((id) => ({ id, worth: worth(id) })).reduce<{ id: number; worth: number } | null>((a, b) => (a && a.worth >= b.worth ? a : b), null);
}

/** Who of the party sees most without looking for anything. Null when nobody is on their feet. */
export const watcher = (world: WorldDb, storyId: number, v: Visit): { id: number; worth: number } | null =>
  best(partyHere(world, storyId, v).filter((id) => isUp(world, storyId, id)), (id) => passive(world, storyId, id, "wis", "perception"));

/** Whether that is enough for this trap. */
export const sees = (by: { worth: number } | null, t: DungeonTrap): boolean => by !== null && by.worth >= TRAP_RULES[t.trap].notice;

export function notice(world: WorldDb, by: number, t: DungeonTrap, write: Write): void {
  write({ do: "notice", id: t.id }, `${world.getPerson(by)!.name} sees it in time. ${t.seen}`);
}

const within = (b: Box, s: Square): boolean => s.x >= b.x && s.x < b.x + b.w && s.y >= b.y && s.y < b.y + b.h;

/** Where everybody is when whoever leads has come to a square of a way: each stands where the one in front of them stood. */
function trail(ground: Ground, from: Square, way: readonly Square[], count: number): Square[] {
  return [...[...way].reverse(), from, ...placesBeside(ground, from, count)].slice(0, count);
}

/** A trap goes off. `way` is how whoever leads came to it, from `from` on, its own square last. Left out: in their hands. */
export function spring(world: WorldDb, storyId: number, v: Visit, t: DungeonTrap, write: Write, came?: { ground: Ground; from: Square; way: readonly Square[] }, hand?: number): void {
  const rule = TRAP_RULES[t.trap];
  const party = partyHere(world, storyId, v);
  const places = came && t.under ? trail(came.ground, came.from, came.way, party.length) : [];
  const under = places.length > 0 ? party.filter((_, i) => places[i] !== undefined && within(t.under!, places[i]!)) : [hand ?? party[0]!];
  write({ do: "spring", id: t.id }, t.springs);
  const level = levelOf(sheetOf(world, party[0]!)) ?? 1;
  const harm = rule.harm[level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0]!;
  // gameplay-toolbox: what comes down on several is rolled once for all of them, as a spell's damage is.
  const times = rule.times ? bookDice.die(rule.times) : 1;
  const thrown = Array.from({ length: harm.count * times }, () => bookDice.die(harm.sides));
  const since = world.currentScene(storyId)?.storyTime;
  for (const id of under) {
    const p = world.getPerson(id)!;
    const off = rule.poisons ? keptOff(world, storyId, id, "poisoned") : undefined;
    const gives: Given[] = rule.poisons && !off ? [{ what: "poisoned", personId: id, who: p.name, by: id, source: rule.by, until: "fight", minutes: rule.poisons, ...(since ? { since } : {}) }] : [];
    harmSaved(world, storyId, p, {
      by: rule.by,
      save: rule.save,
      dc: harm.dc,
      thrown,
      sides: harm.sides,
      kind: rule.kind,
      halves: rule.halves === true,
      ...(rule.poisons ? { against: ["poisoned"], leaves: { gives, says: off ? keptOffWhy(p.name, "poisoned", off) : `${p.name} is Poisoned for an hour.` } } : {}),
    });
  }
}

/** Makes a trap safe that the party knows of. Where that takes a roll, whoever is best at it tries, and a failure sets it off in their hands. */
export function makeSafe(world: WorldDb, storyId: number, v: Visit, t: DungeonTrap, write: Write): boolean {
  const rule = TRAP_RULES[t.trap];
  if (rule.disarm !== undefined) {
    const up = partyHere(world, storyId, v).filter((id) => isUp(world, storyId, id));
    const who = best(up, (id) => passive(world, storyId, id, "dex", "sleight-of-hand", toolFor(world, storyId, id)))!.id;
    const roll = rollCheckNow(world, storyId, { personId: who, kind: "check", ability: "dex", skill: "sleight-of-hand", tool: toolFor(world, storyId, who), dc: rule.disarm, needsSight: true, label: `making ${t.name} safe` }, { writing: false, settles: true });
    if (!roll.check?.success) {
      spring(world, storyId, v, t, write, undefined, who);
      return false;
    }
  }
  write({ do: "disarm", id: t.id }, t.safe);
  return true;
}

/** The party looks a place over, once: whoever sees best rolls for it. Answers what was found. */
export function searchFor(world: WorldDb, storyId: number, v: Visit, at: Square, write: Write): DungeonTrap[] {
  const { d, run } = v;
  const place = placeAt(d, at);
  const name = roomAt(d, at)?.name ?? "the passage";
  if (run.searched.includes(place)) throw new UserError(`You have looked ${name} over for traps already.`, 409);
  const by = watcher(world, storyId, v);
  if (!by) throw new UserError("Nobody is on their feet to look for anything.", 409);
  const roll = rollCheckNow(world, storyId, { personId: by.id, kind: "check", ability: "wis", skill: "perception", dc: SEARCH_DC, needsSight: true, label: "looking for traps" }, { writing: false, settles: true });
  const near = (t: DungeonTrap): boolean => placeAt(d, t) === place || Math.max(Math.abs(t.x - at.x), Math.abs(t.y - at.y)) <= LOOKS;
  const blind = roll.check!.dice.length === 0;
  const found = blind ? [] : d.traps.filter((t) => isLive(run, t) && !isKnown(run, t) && near(t) && TRAP_RULES[t.trap].notice <= roll.total);
  const who = world.getPerson(by.id)!.name;
  write({ do: "search", place }, found.length > 0 ? `${who} looks ${name} over for traps, and finds something.` : `${who} looks ${name} over for traps and finds none.`);
  for (const t of found) write({ do: "notice", id: t.id }, t.seen);
  return found;
}
