// What the Traits of a stat block do to whoever is near, by themselves (src/shared/rulebook-traits.ts; docs/rulebook.md
// R241): a Ghast's stench and a Gibbering Mouther's babble as somebody's turn begins beside them, a Fire Elemental's heat
// as its own turn ends, a Barbed Devil's hide for whoever wrestles with it, and the ground about a Mouther.
//
// Each is a line of its own and nobody's doing, so "Take it back" passes over it.

import { ACT_ID, readAct, type Act } from "../../shared/rulebook-acts.ts";
import type { DamagePart } from "../../shared/rulebook-attack.ts";
import { boardOf, standOf, type Board } from "../../shared/rulebook-board.ts";
import { fits } from "../../shared/rulebook-map.ts";
import { ledBy, type FightState } from "../../shared/rulebook-fight.ts";
import { BURNS } from "../../shared/rulebook-fire.ts";
import { heldBy, holding } from "../../shared/rulebook-grapple.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { babble, babbleKept, babbleSays, dousedWhy, glowSays, nearSays, runsWhy, searsWhy, staresSays, stuckWhy, sunWhy, traitOf, traitsOf, type Does, type Trait } from "../../shared/rulebook-traits.ts";
import { retortsOf } from "../../shared/rulebook-retorts.ts";
import { squaresIn, standsAround, type AreaView } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { useAct } from "./acts.ts";
import { runsOver } from "./board.ts";
import { deals } from "./clings.ts";
import { apart, dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { changeHitPoints, rollCheckNow, sceneIds, standingNow } from "./full.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { getSetting } from "./light.ts";
import { inSun } from "./lit.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { cannotSee } from "./sight.ts";
import { lastingNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { canAct } from "./tilts.ts";
import { isSunk } from "./water.ts";

type Person = { id: number; name: string };
type Near = Trait & { does: Extract<Does, { is: "reeks" | "glows" }> };

/** With no map to measure on, what reaches no farther than this is for whoever is hand to hand, and the rest is for everybody in the fight. */
const BESIDE_FEET = 10;

/** Who of the fight is this near somebody, and lives. */
function nearTo(world: WorldDb, storyId: number, personId: number, feet: number): number[] {
  const fight = fightNow(world, storyId);
  if (!fight) return [];
  const here = sceneIds(world, storyId);
  const board = boardOf(linesNow(world, storyId));
  const me = board && standOf(board, personId);
  const beside = stanceNow(world, storyId).near.get(personId);
  const on = lastingNow(world, storyId);
  return fight.fighters
    .map((f) => f.personId)
    .filter((id) => {
      if (id === personId || !here.includes(id) || standingNow(world, storyId, id).state === "dead") return false;
      const at = me && standOf(board, id);
      return at ? standsAround(board, on, me, at, feet) : feet > BESIDE_FEET || beside?.has(id) === true;
    });
}

const against = (world: WorldDb, storyId: number, a: number, b: number): boolean => {
  const side = (id: number): string | undefined => fightNow(world, storyId)?.fighters.find((f) => f.personId === id)?.side;
  return side(a) !== side(b);
};

/** Who what comes at the end of their turn gets to, and nobody where it is not about them now. A curse takes hold of nobody twice. */
function glowsOn(world: WorldDb, storyId: number, by: number, t: Near, act: Act | undefined): number[] {
  if (t.does.is !== "glows" || (t.does.idle && !canAct(world, storyId, by)) || (t.does.wet && !isSunk(world, storyId, by))) return [];
  const { feet, foes } = t.does;
  const curse = act?.leaves.some((l) => l.what === "accursed");
  const on = curse ? lastingNow(world, storyId) : [];
  return nearTo(world, storyId, by, feet).filter((id) => (!foes || against(world, storyId, by, id)) && !on.some((g) => g.what === "accursed" && g.personId === id && g.source === t.name));
}

/** It as an action that is done to them: nobody presses it, and it costs nothing. */
function actOf(t: Near): Act | undefined {
  if (t.does.is === "reeks") return readAct({ name: t.name, text: t.does.act });
  const { feet, part, act, foes, burns } = t.does;
  if (act) return readAct({ name: t.name, text: act });
  if (!part) return undefined;
  return {
    name: t.name,
    ability: "con",
    dc: 0,
    sure: true,
    who: { is: "area", area: { shape: "emanation", feet, self: true }, most: null, ...(foes ? { foes: true as const } : {}) },
    damage: [part],
    half: false,
    leaves: burns ? [{ what: "burning", until: "fight", starts: { ...BURNS } }] : [],
    yours: "",
    text: t.text,
  };
}

/** A Chain Devil's Unnerving Gaze is a Reaction to somebody's turn beginning near it, and is as a stench is but for that (docs/rulebook.md R253). */
const staresOf = (sheet: Parameters<typeof retortsOf>[0]): Near[] =>
  retortsOf(sheet).flatMap((x) => (x.does.is === "stares" ? [{ name: x.name, text: x.text, does: { is: "reeks" as const, feet: x.does.feet, act: x.does.act, foes: true as const, sees: true as const, idle: true as const, answers: true as const } }] : []));

const nearsOf = (world: WorldDb, storyId: number, personId: number): Near[] => {
  const sheet = sheetIn(world, storyId, personId);
  return [...traitsOf(sheet).filter((t): t is Near => t.does.is === "reeks" || t.does.is === "glows"), ...staresOf(sheet)];
};

/** Whether it has come already in this turn, for this one where it is about one. */
function cameNow(world: WorldDb, storyId: number, by: number, action: string, to?: number): boolean {
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l.fight) return false;
    if (l.use?.personId === by && l.use.action === action && (to === undefined || l.use.saves?.some((s) => s.targetId === to))) return true;
  }
  return false;
}

/** What is a Reaction takes theirs, and whoever it is for is somebody they see. Enemies that fight plainly let it be. */
function stares(world: WorldDb, storyId: number, by: Person, to: Person): boolean {
  const me = fightNow(world, storyId)?.fighters.find((f) => f.personId === by.id);
  if (!me || me.own || (me.side === "against" && getSetting(world).foesPlain)) return false;
  return turnLeftNow(world, storyId, by.id)?.left.reaction === true && cannotSee(world, storyId, by, to) === undefined;
}

/** Whether somebody whose turn begins has to do with what is about another. */
function reaches(world: WorldDb, storyId: number, by: Person, t: Near, act: Act, to: Person): boolean {
  if (t.does.is !== "reeks") return false;
  const { feet, foes, kinds, sees, idle, answers } = t.does;
  if (foes && !against(world, storyId, by.id, to.id)) return false;
  if (kinds && !kinds.includes(kindOf(sheetIn(world, storyId, to.id)) ?? "")) return false;
  if (idle && !canAct(world, storyId, by.id)) return false;
  if (!nearTo(world, storyId, by.id, feet).includes(to.id)) return false;
  if (sees && cannotSee(world, storyId, to, by) !== undefined) return false;
  if (answers && !stares(world, storyId, by, to)) return false;
  const on = lastingNow(world, storyId);
  if (act.immune && on.some((g) => g.what === "unmoved" && g.personId === to.id && g.by === by.id && g.source === act.name)) return false;
  // Nothing is rolled for what could do nothing to them: a Ghoul beside its Ghast cannot be Poisoned.
  return act.leaves.some((l) => !keptOff(world, storyId, to.id, l.what, by.id));
}

/**
 * What is about others that comes to somebody for being near them, wherever they stand now (unsafe.ts): who it is of, how
 * far it reaches, what it does, and whether they are that near. What is a Reaction of somebody's is not reckoned with.
 */
export function reeksOn(world: WorldDb, storyId: number, me: Person): { by: number; feet: number; act: Act; close: boolean }[] {
  const here = sceneIds(world, storyId);
  const on = lastingNow(world, storyId);
  return (fightNow(world, storyId)?.fighters ?? []).flatMap((f) => {
    if (f.personId === me.id || !here.includes(f.personId) || standingNow(world, storyId, f.personId).state === "dead") return [];
    return nearsOf(world, storyId, f.personId).flatMap((t) => {
      const act = actOf(t);
      const { feet, foes } = t.does;
      if (!act || (foes && !against(world, storyId, f.personId, me.id)) || (t.does.idle && !canAct(world, storyId, f.personId))) return [];
      if (t.does.is === "glows" && (standingNow(world, storyId, f.personId).state !== "up" || (t.does.wet && !isSunk(world, storyId, f.personId)))) return [];
      if (t.does.is === "reeks") {
        const { kinds, answers } = t.does;
        if (answers || (kinds && !kinds.includes(kindOf(sheetIn(world, storyId, me.id)) ?? ""))) return [];
        if (act.immune && on.some((g) => g.what === "unmoved" && g.personId === me.id && g.by === f.personId && g.source === act.name)) return [];
      }
      return [{ by: f.personId, feet, act, close: nearTo(world, storyId, f.personId, feet).includes(me.id) }];
    });
  });
}

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Which of somebody's own a request is for. */
function askedOne(world: WorldDb, storyId: number, raw: unknown): { by: Person; trait: Near; act: Act; action: string } | undefined {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  const by = world.getPerson(whole(r.personId));
  const trait = by && nearsOf(world, storyId, by.id).find((t) => `${ACT_ID}${t.name}` === r.action);
  const act = trait && actOf(trait);
  return by && trait && act ? { by, trait, act, action: `${ACT_ID}${trait.name}` } : undefined;
}

export const isNearby = (world: WorldDb, raw: unknown, storyId: number): boolean => askedOne(world, storyId, raw) !== undefined;

/** It gets to whoever it is for. Nobody presses it, so a request for it is the app's own line made again. */
export function useNearby(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { by, trait, act, action } = askedOne(world, storyId, raw)!;
  const no = (): never => {
    throw new UserError(`${act.name} comes by itself, as a turn near ${by.name} ${trait.does.is === "glows" ? "ends" : "begins"}.`, 409);
  };
  const fight = fightNow(world, storyId);
  const turns = fight ? [fight.turn, ...ledBy(fight, fight.turn).map((f) => f.personId)] : [];
  if (trait.does.is === "glows") {
    if (!turns.includes(by.id) || cameNow(world, storyId, by.id, action)) return no();
    const foes = trait.does.foes === true;
    const ids = glowsOn(world, storyId, by.id, trait, act);
    if (ids.length === 0) return no();
    return useAct(world, storyId, { personId: by.id, action, targets: ids }, { writing: opts.writing, answers: { act, paid: true, asked: { personId: by.id, action }, itself: glowSays(by.name, foes) } });
  }
  const to = world.getPerson(whole((raw as { target?: unknown }).target));
  if (!to || !turns.includes(to.id) || cameNow(world, storyId, by.id, action, to.id) || !reaches(world, storyId, by, trait, act, to)) return no();
  return useAct(world, storyId, { personId: by.id, action, target: to.id }, { writing: opts.writing, answers: { act, ...(trait.does.answers ? {} : { paid: true }), asked: { personId: by.id, action, target: to.id }, itself: trait.does.answers ? staresSays(to.name, by.name) : nearSays(to.name, by.name) } });
}

/** Whoever is no longer in the scene, or out of its reach after all, is left out of it, and the turn goes on. */
function quietly(doing: () => unknown): void {
  try {
    apart(doing);
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
  }
}

/** Somebody's turn begins: what they go through for standing where they do, and what whoever wrestles with them does. */
export function nearbyBegins(world: WorldDb, storyId: number, personId: number): void {
  const fight = fightNow(world, storyId);
  const me = world.getPerson(personId);
  const here = sceneIds(world, storyId);
  if (!fight || !me || !here.includes(personId)) return;
  // monsters-a-z/barbed-devil: "At the start of each of its turns, the devil deals 5 (1d10) Piercing damage to any creature
  // it is grappling or any creature grappling it."
  const pricks = traitOf(sheetIn(world, storyId, personId), "pricks");
  if (pricks && standingNow(world, storyId, personId).state === "up") {
    const on = lastingNow(world, storyId);
    for (const id of new Set([...holding(on, personId).map((g) => g.personId), ...heldBy(on, personId).map((g) => g.by)])) {
      const who = world.getPerson(id)?.name ?? "";
      const g: Given = { what: "grappled", personId: id, who, by: personId, source: pricks.name, until: "fight" };
      deals(world, storyId, g, { ...pricks.does.part }, "begins");
    }
  }
  // monsters-a-z/vampire-spawn: "The vampire takes 20 Radiant damage if it starts its turn in sunlight." As mist it resists
  // everything but that.
  const wilts = traitOf(sheetIn(world, storyId, personId), "wilts");
  const takes = wilts?.does.takes;
  if (wilts && takes && standingNow(world, storyId, personId).state !== "dead" && inSun(world, storyId, personId)) {
    quietly(() => changeHitPoints(world, storyId, { personId, action: "damage", amount: takes.amount, kind: takes.kind }, { writing: false, why: [sunWhy(wilts.name)], began: true, from: wilts.name, bare: true }));
  }
  for (const f of fight.fighters) {
    if (f.personId === personId || !here.includes(f.personId)) continue;
    const by = { id: f.personId, name: f.name };
    for (const t of nearsOf(world, storyId, f.personId)) {
      if (t.does.is !== "reeks" || standingNow(world, storyId, personId).state !== "up" || standingNow(world, storyId, f.personId).state === "dead") continue;
      const act = actOf(t);
      if (act && reaches(world, storyId, by, t, act, me)) quietly(() => useNearby(world, storyId, { personId: by.id, action: `${ACT_ID}${t.name}`, target: me.id }, { writing: false }));
    }
    quietly(() => babbles(world, storyId, me, by, { writing: false }));
  }
}

/** Damage that a Trait of theirs deals for where somebody walks or stands, in a line of its own. */
function harms(world: WorldDb, storyId: number, by: Person, to: Person, name: string, part: DamagePart, why: (dice: number[]) => string): void {
  const dice = Array.from({ length: part.count }, () => dieOf(by.id, part.sides));
  quietly(() => changeHitPoints(world, storyId, { personId: to.id, action: "damage", amount: dice.reduce((a, b) => a + b, part.plus), kind: part.kind }, { writing: false, why: [why(dice)], began: true, from: name }));
}

/** Whose space something that burns has been in this turn. */
export function searedNow(world: WorldDb, storyId: number, by: number, name: string): number[] {
  const out: number[] = [];
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0 && !lines[i]!.fight; i--) {
    const e = lines[i]!.book;
    if (e?.type === "damage" && e.from === name && e.personId !== by) out.push(e.personId);
  }
  return out;
}

/** It comes into somebody's space, and what it is made of gets to them (docs/rulebook.md R243). */
export function sears(world: WorldDb, storyId: number, by: Person, trait: Trait & { does: Extract<Does, { is: "shares" }> }, personId: number): void {
  const to = world.getPerson(personId);
  const part = trait.does.sears;
  if (to && part && standingNow(world, storyId, personId).state !== "dead") harms(world, storyId, by, to, trait.name, part, (dice) => searsWhy(trait.name, part, dice, by.name));
}

/**
 * They have come 5 feet through water, and it deals them what it does (docs/rulebook.md R259): "for every 5 feet the
 * elemental moves in water". Whether they are still on their feet.
 */
export function douses(world: WorldDb, storyId: number, by: Person): boolean {
  const trait = traitOf(sheetIn(world, storyId, by.id), "douses");
  if (trait) harms(world, storyId, by, by, trait.name, trait.does.part, (dice) => dousedWhy(trait.name, trait.does.part, dice));
  return standingNow(world, storyId, by.id).state === "up";
}

/** "It takes 5 (1d10) Force damage if it ends its turn inside an object." */
function stuckIn(world: WorldDb, storyId: number, by: Person): void {
  const trait = traitOf(sheetIn(world, storyId, by.id), "passes");
  const board = trait && boardOf(linesNow(world, storyId));
  const at = board && standOf(board, by.id);
  if (trait && at && !fits(board.ground, at, at.size)) harms(world, storyId, by, by, trait.name, trait.does.part, (dice) => stuckWhy(trait.name, trait.does.part, dice));
}

/** A turn is about to pass: the heat of whoever's it was gets to those near them. */
export function nearbyEnds(world: WorldDb, storyId: number, state: FightState): void {
  for (const id of [state.turn, ...ledBy(state, state.turn).map((f) => f.personId)]) {
    const by = world.getPerson(id);
    if (!by || !sceneIds(world, storyId).includes(id) || standingNow(world, storyId, id).state !== "up") continue;
    stuckIn(world, storyId, by);
    // "The vampire takes 20 Acid damage if it ends its turn in running water."
    const wilts = traitOf(sheetIn(world, storyId, id), "wilts");
    const wet = wilts?.does.water;
    if (wilts && wet && runsOver(world, storyId, id)) quietly(() => changeHitPoints(world, storyId, { personId: id, action: "damage", amount: wet.amount, kind: wet.kind }, { writing: false, why: [runsWhy(wilts.name)], began: true, from: wilts.name }));
    for (const t of nearsOf(world, storyId, id)) {
      if (cameNow(world, storyId, id, `${ACT_ID}${t.name}`)) continue;
      if (glowsOn(world, storyId, id, t, actOf(t)).length > 0) quietly(() => useNearby(world, storyId, { personId: id, action: `${ACT_ID}${t.name}` }, { writing: false }));
    }
  }
}

/**
 * monsters-a-z/gibbering-mouther: "any creature that starts its turn within 20 feet of the mouther while it is babbling".
 * Whoever fails throws a d8, and their turn is held to what it says as a Confusion would hold it (mind.ts, command.ts).
 */
function babbles(world: WorldDb, storyId: number, me: Person, by: Person, opts: { writing: boolean }): DiceRoll | null {
  const trait = traitOf(sheetIn(world, storyId, by.id), "babbles");
  if (!trait || standingNow(world, storyId, me.id).state !== "up" || !canAct(world, storyId, by.id) || !nearTo(world, storyId, by.id, trait.does.feet).includes(me.id)) return null;
  // One word at a time: a Command they follow this turn comes first.
  if (lastingNow(world, storyId).some((g) => g.what === "commanded" && g.personId === me.id && g.until === "turn")) return null;
  let d = 0;
  let wind = 0;
  const thrown = (): void => {
    if (d > 0) return;
    d = dieOf(me.id, 8);
    wind = babble(d) === "Wander" ? dieOf(me.id, 4) : 0;
  };
  return rollCheckNow(
    world,
    storyId,
    { personId: me.id, kind: "save", ability: trait.does.ability, dc: trait.does.dc, label: trait.name, babble: { by: by.id } },
    {
      writing: opts.writing,
      began: true,
      gives: (success) => {
        if (success) return [];
        thrown();
        return [{ what: "commanded", personId: me.id, who: me.name, by: by.id, source: trait.name, until: "turn", word: babble(d), ...(wind ? { amount: wind } : {}) }];
      },
      comes: (success) => {
        if (success) return [babbleKept(me.name)];
        thrown();
        return [babbleSays(me.name, d, wind)];
      },
    },
  );
}

/** That saving throw, made again from what was asked for (lasting.ts `checkAgain`). Null when the request was no such roll. */
export function babbleAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }): DiceRoll | null {
  const r = (request && typeof request === "object" ? request : {}) as { personId?: unknown; babble?: { by?: unknown } };
  const me = world.getPerson(whole(r.personId));
  const by = r.babble && typeof r.babble === "object" ? world.getPerson(whole(r.babble.by)) : undefined;
  return me && by ? babbles(world, storyId, me, by, opts) : null;
}

/** The ground about somebody that is Difficult Terrain by a Trait of theirs, for the map and whoever walks on it. */
export function mires(world: WorldDb, storyId: number, board: Board): AreaView[] {
  const fight = fightNow(world, storyId);
  return (fight?.fighters ?? []).flatMap((f): AreaView[] => {
    const trait = traitOf(sheetIn(world, storyId, f.personId), "mires");
    const at = trait && standOf(board, f.personId);
    if (!trait || !at || standingNow(world, storyId, f.personId).state === "dead") return [];
    return [{ by: f.personId, source: trait.name, squares: [...squaresIn(board.ground, { shape: "emanation", feet: trait.does.feet, from: { x: at.x, y: at.y, size: at.size } })], rough: true }];
  });
}
