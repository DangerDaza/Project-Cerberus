// A spell's area that stays where it was cast, in a fight of a world played the Full way: the saving throw of whoever
// starts a turn there, and getting out of it (src/shared/rulebook-area.ts, docs/rulebook.md R107).
//
// Nothing new is kept. Who stands in an area is something a casting's line left on them; the saving throw is a check's
// line of the usual kind, marked as the turn's beginning's; and walking out is a move told, one of the fight's own lines
// (src/shared/rulebook-tell.ts), which takes that off them again.

import { passesOver } from "../../shared/rulebook-aloft.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { AROUND_STEP, areaOf, beginsCame, beginsLabel, caught, comesOverWords, dropsCame, endsLabel, entersLabel, fellIn, fellOnWay, fellOut, goesInWords, heldIn, hurtsPlain, hurtsWhy, leavesWords, noHarm, notIn, notOut, notStruck, standsIn, stopsShort, takenOut, tooFar, tooFarIn, turnCame, walkInFeet, walkTimes, walkWorst, walksWhy, vanishesWords } from "../../shared/rulebook-area.ts";
import type { Fighter, FightState } from "../../shared/rulebook-fight.ts";
import { canAct, damageTypeFrom, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import { holding } from "../../shared/rulebook-grapple.ts";
import { INK } from "../../shared/rulebook-ink.ts";
import { feebleDie, GIVEN_CONDITIONS, SPEED_ZERO, dealtBy, feebleDamageWhy, lastingFeeble, lastingSprint, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { outside } from "../../shared/rulebook-wards.ts";
import { ownDoes } from "../../shared/rulebook-own-now.ts";
import { SQUARE_FEET } from "../../shared/rulebook-map.ts";
import { givenFrom } from "../../shared/rulebook-leaves.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { quickOf } from "../../shared/rulebook-quick.ts";
import { afterWords, didWords } from "../../shared/rulebook-short.ts";
import { spellLeaves } from "../../shared/rulebook-spell-leaves.ts";
import { spillOf } from "../../shared/rulebook-spills.ts";
import { heldLine, type Held } from "../../shared/rulebook-spells.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, stepFeet, type Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { dieOf, writeRoll } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { changeHitPoints, hurtNow, requireFull, rollCheckNow, sceneIds, standingIn, standingView } from "./full.ts";
import { castingNow } from "./hold.ts";
import { countedConditions } from "./light.ts";
import { heldOff } from "./proof.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { sheetIn } from "./shape.ts";
import { unseenNow } from "./sight.ts";
import { charge, lastingNow, linesNow, stanceNow } from "./stance.ts";
import { opening } from "./tell.ts";
import { vitalsNow } from "./used.ts";
import { inAura } from "./wards.ts";
import { isSunk } from "./water.ts";
import { boardNow, stepsOut } from "./board.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

// ---- the saving throw as a turn begins there

/**
 * A turn has just begun for somebody: every area they stand in asks its saving throw of them, unless it holds them
 * already. spells/spell-descriptions/web: "The first time a creature enters the webs on a turn or starts its turn
 * there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until it
 * breaks free."
 */
export function areaBegins(world: WorldDb, storyId: number, personId: number): void {
  for (const g of standsIn(lastingNow(world, storyId), personId)) {
    if (g.enters?.when === "end" || g.enters?.comes) continue;
    try {
      areaSave(world, storyId, g, { writing: false });
    } catch (err) {
      // Whoever is no longer in the scene rolls nothing, and the turn goes on.
      if (!(err instanceof UserError)) throw err;
    }
  }
}

/**
 * A turn is about to pass: every area that asks its saving throw of whoever ends a turn there asks it now.
 * spells/spell-descriptions/grease: "A creature that enters the area or ends its turn there must also succeed on that
 * save or fall Prone." `made` are the saving throws of this turn's end that stand already (lasting.ts): the turn
 * passes a second time after one of them was mended or thrown again.
 */
export function areaEnds(world: WorldDb, storyId: number, personId: number, made: readonly { personId: number; by: number; source: string }[]): void {
  for (const g of standsIn(lastingNow(world, storyId), personId)) {
    if (g.enters?.when !== "end" || made.some((m) => m.personId === personId && m.by === g.by && m.source === g.source)) continue;
    // spells/spell-descriptions/moonbeam: "A creature makes this save only once per turn."
    if (g.enters.once && savedThisTurn(world, storyId, personId, g.source)) continue;
    try {
      areaSave(world, storyId, g, { writing: false });
    } catch (err) {
      // Whoever is no longer in the scene rolls nothing, and the turn passes all the same.
      if (!(err instanceof UserError)) throw err;
    }
  }
}

/**
 * One of them, rolled: a check's line that leaves on them what a failure brings. Null when nothing is asked of them.
 * `entering`: it is the saving throw of whoever has just come into the area (walkIn), whatever turn it asks it of.
 */
export function areaSave(world: WorldDb, storyId: number, g: Given, opts: { writing: boolean; entering?: true }): DiceRoll | null {
  const enters = g.enters;
  // What was spilled on the ground is no spell, and nobody's blow: it hurts whoever treads on it, held by it or not.
  const spill = spillOf(g.source);
  if (!enters || g.safe || (caught(lastingNow(world, storyId), g) && !(enters.hurts && (spill || ownDoes(g.source))))) return null;
  const entering = opts.entering === true;
  const ends = !entering && enters.when === "end";
  const mark = { by: g.by, source: g.source };
  if (standingIn(world, storyId, g.personId).standing.state === "dead") return null;
  if (enters.ability === "") return enters.hurts ? areaHarm(world, storyId, g, enters.hurts, entering ? entersLabel(g.source, g.around) : ends ? endsLabel(g.source) : beginsLabel(g.source)) : null;
  // What they cannot have does not take hold of them (docs/rulebook.md R94), and then there is nothing to roll for.
  // Neither does what rides on it ("While Poisoned in this way"), which the spell as it is written says of each.
  const written = spellLeaves(g.source)?.leaves.find((l) => l.what === "within")?.enters?.leaves ?? [];
  const rides = (what: string) => written.find((w) => w.what === what)?.with;
  const off = heldOff(world, storyId, { id: g.personId, name: g.who }, enters.then.map((t) => ({ what: t.what, until: t.until, ...(rides(t.what) ? { with: rides(t.what)! } : {}) })), g.by);
  const then = enters.then.filter((t) => off.leaves.some((l) => l.what === t.what));
  const hurts = enters.hurts;
  // spells/spell-descriptions/sleet-storm: "or have the Prone condition and lose Concentration". The spell they hold,
  // which a failed saving throw ends; for an area that deals damage, the damage's own saving throw answers for it.
  const drops = enters.drops && !hurts ? castingNow(world, storyId, g.personId).holding : "";
  const pushes = enters.pushes ?? 0;
  if (then.length === 0 && !hurts && !drops && pushes === 0) return null;
  const against = then.map((t) => t.what as string).filter((w) => (GIVEN_CONDITIONS as readonly string[]).includes(w));
  const spent = lastOf(world, storyId, g);
  return rollCheckNow(
    world,
    storyId,
    // `began` or `ended` stays with what was asked for, so the line is made again as what it was (areaAgain).
    {
      personId: g.personId,
      kind: "save",
      ability: enters.ability,
      dc: enters.dc,
      label: entering ? entersLabel(g.source, g.around) : ends ? endsLabel(g.source) : beginsLabel(g.source),
      against,
      ...(entering ? { entered: mark } : ends ? { ended: mark } : { began: mark }),
    },
    {
      writing: opts.writing,
      // One a turn begins with is the app's doing after the turn was handed over; one it ends with is a saving
      // throw of the turn's end like any other (lasting.ts); one made on the way in is part of the blow they went
      // in for, and so the doing of whoever struck it.
      ...(entering ? {} : ends ? { due: mark } : { began: true as const }),
      // The damage of a saving throw made on the way in, or as a turn begins there, is the doing of whoever the area is of, as a turn's end's is.
      ...(!ends && hurts && !spill ? { dealer: g.by } : {}),
      ...(spill ? {} : { spell: true as const }),
      gives: (success) => (success ? [] : then),
      ...(spent ? { lifts: () => spent } : {}),
      ...(pushes > 0 ? { away: (success: boolean) => (success ? [] : [{ personId: g.personId, feet: pushes, by: g.by }]) } : {}),
      comes: (success) => spill ? [spill.came(g.who, success)] : [
        // An area that only deals damage holds nobody: its line says the damage, and no more.
        ...(pushes > 0 ? [success ? `${g.who} stands fast against ${areaOf(g.source)}.` : `${g.who} is driven ${pushes} feet back.`] : []),
        ...(then.length > 0 || (!hurts && !pushes && (success || !drops))
          ? [
              // What lasts only the turn it began in says so, and what that turn does not hold (Stinking Cloud).
              then.every((t) => t.until === "turn")
                ? turnCame(g.who, g.source, success, against.map((w) => `${w[0]!.toUpperCase()}${w.slice(1)}`), then.some((t) => t.what === "no-action"))
                : beginsCame(g.who, g.source, success, against.map((w) => `${w[0]!.toUpperCase()}${w.slice(1)}`), then.some((t) => t.breaks !== undefined), entering),
            ]
          : []),
        ...(entering && !success && then.length > 0 ? [notStruck(g.who)] : []),
      ],
      ...(hurts
        ? { hurts: (success: boolean) => areaHurt(world, storyId, g, hurts, success) }
        : drops
          ? {
              // It ends with no saving throw of its own: the one that failed was it.
              hurts: (success: boolean) =>
                success ? null : { held: { personId: g.personId, who: g.who, spell: drops, why: "fell" as const, mode: "normal" as const, dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] }, says: [dropsCame(g.who, drops, g.source)] },
            }
          : {}),
    },
  );
}

/** What an area of so many saving throws takes with it as it asks its last one. */
function lastOf(world: WorldDb, storyId: number, g: Given): Lift[] | undefined {
  const times = g.enters?.times;
  if (!times) return undefined;
  let made = 1;
  for (const l of [...linesNow(world, storyId)].reverse()) {
    if (l.cast?.personId === g.by && l.cast.spell === g.source && l.cast.how !== "again") break;
    if (l.check && (l.label === beginsLabel(g.source) || l.label === entersLabel(g.source) || l.label === endsLabel(g.source))) made++;
  }
  return made < times ? undefined : lastingNow(world, storyId).flatMap((x) => ((x.what === "within" || x.what === "lays") && x.by === g.by && x.source === g.source ? [{ personId: x.personId, what: x.what, by: x.by, source: x.source }] : []));
}

/** The damage of an area that asks no saving throw for it, in a line of its own. */
function areaHarm(world: WorldDb, storyId: number, g: Given, hurts: NonNullable<NonNullable<Given["enters"]>["hurts"]>, label: string): DiceRoll | null {
  const scene = world.currentScene(storyId);
  if (!scene) return null;
  const { says, ...hurt } = areaHurt(world, storyId, g, hurts, false);
  const data: DiceRoll = { label, sides: 0, rolled: 0, bonus: 0, total: 0, ...hurt, began: true, harms: { by: g.by, source: g.source } };
  writeRoll(world, { storyId, sceneId: scene.id, text: says.join(" "), data });
  return data;
}

/**
 * The damage an area's saving throw is for, thrown with it. spells/spell-descriptions/moonbeam: "On a failed save, a
 * creature takes 2d10 Radiant damage". "On a successful save, a creature takes half as much damage only." The dice
 * are the caster's, as the spell's are at its casting, and so is what is taken off them (docs/rulebook.md R105).
 */
function areaHurt(world: WorldDb, storyId: number, g: Given, hurts: NonNullable<NonNullable<Given["enters"]>["hurts"]>, success: boolean): { book?: BookEvent; stood?: Stood; held?: Held; says: string[]; lifts?: Lift[] } {
  const dice = Array.from({ length: hurts.count }, () => dieOf(g.by, hurts.sides));
  const feeble = spillOf(g.source) ? undefined : lastingFeeble(lastingNow(world, storyId), g.by);
  const off = feeble ? dieOf(g.by, feebleDie(feeble)) : 0;
  const rolled = Math.max(0, dice.reduce((a, b) => a + b, 0) + (hurts.plus ?? 0) - off);
  // rules-glossary/rules-definitions/round-down: "Whenever you divide or multiply a number in the game, round down if you end up with a fraction".
  // An aura of the world's own turns the half of a success into nothing.
  const proof = success && hurts.half && inAura(world, storyId, lastingNow(world, storyId)).some((x) => x.what === "proofed" && x.personId === g.personId);
  const amount = success ? (hurts.half && !proof ? Math.floor(rolled / 2) : 0) : rolled;
  const halved = success && hurts.half ? amount : undefined;
  const why = [hurts.count > 0 ? hurtsWhy(g.source, dice, hurts.sides, hurts.kind, halved) : hurtsPlain(g.source, hurts.plus ?? 0, hurts.kind, halved), ...(feeble ? [feebleDamageWhy(feeble, off)] : []), ...(proof ? [`${g.who} takes none of the half.`] : [])];
  // As much again of a second type, with dice of its own.
  const more = hurts.and ? Array.from({ length: hurts.count }, () => dieOf(g.by, hurts.sides)) : [];
  const sum = more.reduce((a, b) => a + b, 0);
  const beside = hurts.and ? (success ? (hurts.half && !proof ? Math.floor(sum / 2) : 0) : sum) : 0;
  if (hurts.and) why.push(hurtsWhy(g.source, more, hurts.sides, hurts.and, success && hurts.half ? beside : undefined));
  const hurt = amount > 0 ? hurtNow(world, storyId, g.personId, amount, damageTypeFrom(hurts.kind) ?? "", { from: g.source, ...(beside > 0 ? { beside: { amount: beside, kind: damageTypeFrom(hurts.and!) ?? "" } } : {}) }) : null;
  if (!hurt) return { says: [...why, noHarm(g.who)] };
  // spells/spell-descriptions/guardian-of-faith: "The guardian vanishes when it has dealt a total of 60 damage."
  const dealt = g.most === undefined || hurt.book.type !== "damage" ? 0 : areaDealt(world, storyId, g) + hurt.book.taken;
  const gone = g.most !== undefined && dealt >= g.most;
  const lifts = gone ? lastingNow(world, storyId).flatMap((x) => ((x.what === "within" || x.what === "lays") && x.by === g.by && x.source === g.source ? [{ personId: x.personId, what: x.what, by: x.by, source: x.source }] : [])) : [];
  return { ...hurt, says: [...why, ...hurtSays(hurt), ...(gone ? [vanishesWords(dealt)] : [])], ...(gone ? { lifts } : {}) };
}

/** What an area has dealt in all since it was cast, by the lines of its saving throws. */
function areaDealt(world: WorldDb, storyId: number, g: Given): number {
  let sum = 0;
  for (const l of [...linesNow(world, storyId)].reverse()) {
    if (l.cast?.personId === g.by && l.cast.spell === g.source && l.cast.how !== "again") break;
    if (l.book?.type === "damage" && dealtBy(l) === g.by && (l.label === beginsLabel(g.source) || l.label === entersLabel(g.source) || l.label === endsLabel(g.source))) sum += l.book.taken;
  }
  return sum;
}

/** What the damage did, in the words the fight's short lines use, with the reasons it was more or less. */
function hurtSays(hurt: { book: BookEvent; stood: Stood; held?: Held }): string[] {
  const e = hurt.book;
  if (e.type !== "damage") return [];
  return [`${e.who} takes ${didWords(e)} and ${afterWords(hurt.stood)}.`, ...e.because, ...(hurt.held ? [heldLine(hurt.held)] : [])];
}

/**
 * An area's saving throw, made again from what was asked for (lasting.ts `checkAgain`): the line it takes the place
 * of is gone by now, so the area asks it of them once more. Null when the request was no such roll, or they stand
 * there no longer.
 */
export function areaAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }): DiceRoll | null {
  const r = (request && typeof request === "object" ? request : {}) as { personId?: unknown; began?: { by?: unknown; source?: unknown }; ended?: { by?: unknown; source?: unknown }; entered?: { by?: unknown; source?: unknown } };
  const mark = r.began ?? r.ended ?? r.entered;
  if (!mark || typeof mark !== "object") return null;
  const entering = r.entered !== undefined;
  const g = standsIn(lastingNow(world, storyId), whole(r.personId)).find((x) => x.by === mark.by && x.source === mark.source && (entering || (x.enters?.when === "end") === (r.ended !== undefined)));
  return g ? areaSave(world, storyId, g, { ...opts, ...(entering ? { entering: true as const } : {}) }) : null;
}

// ---- walking in

/**
 * The areas somebody would have to go into to come within `reach` feet of another, who stands in them or has one
 * around them. None from inside one, or beside them already; and none on a map, where the squares they walk over take
 * them in (zones.ts).
 */
export function waysIn(world: WorldDb, storyId: number, meId: number, targetId: number, reach: number): Given[] {
  if (boardNow(world, storyId)) return [];
  const lasting = lastingNow(world, storyId);
  if (standsIn(lasting, meId).some((g) => g.out !== undefined)) return [];
  if (stanceNow(world, storyId).near.get(meId)?.has(targetId)) return [];
  const around = lasting.filter((g) => g.what === "emanates" && g.personId === targetId);
  return [...standsIn(lasting, targetId).map(asMet), ...around].filter((g) => g.out !== undefined && !spared(world, storyId, g, meId) && walkInFeet(g.out, reach, g.flat) > 0);
}

/** An area as an enemy meets it who comes at somebody it leaves alone (Guardian of Faith): with its way in, and all it asks. */
function asMet(g: Given): Given {
  if (!g.safe) return g;
  const { safe: _safe, ...rest } = g;
  const out = spellLeaves(g.source)?.leaves.find((l) => l.what === "within")?.out;
  return { ...rest, ...(out !== undefined ? { out } : {}) };
}

/**
 * Whether an area around its caster leaves somebody alone. spells/spell-descriptions/spirit-guardians: "When you
 * cast this spell, you can designate creatures to be unaffected by it." With no map and nobody to ask later, the
 * caster is taken to have designated their own side of the fight; the area is their own, and never theirs to enter.
 */
export function spared(world: WorldDb, storyId: number, g: Given, personId: number): boolean {
  // What lies on the ground does nothing to whoever is above it (docs/rulebook.md R159).
  if (passesOver(lastingNow(world, storyId), g.source, personId)) return true;
  // Ink is in the water, and so is whoever it hides (docs/rulebook.md R287).
  if (g.source === INK && !isSunk(world, storyId, personId)) return true;
  // "The spider ignores movement restrictions caused by webs" (docs/rulebook.md R243).
  if (g.source === "Web" && traitOf(sheetIn(world, storyId, personId), "webs")) return true;
  // Nor does any area reach somebody on another plane, or shut in a sphere (R172).
  if (outside(lastingNow(world, storyId), personId)) return true;
  // Guardian of Faith: "Any enemy that moves to a space within 10 feet of the guardian".
  if (!g.around && !g.foes) return false;
  if (g.by === personId) return true;
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = (id: number): string | undefined => fighters.find((f) => f.personId === id)?.side;
  return side(personId) === undefined || side(personId) === side(g.by);
}

/** What an area around its caster does to the Speed of whoever is in it, as something that lasts on them. */
export const slowed = (g: Given, to: { id: number; name: string }, speed: number): Given[] =>
  g.around || ownDoes(g.source)
    ? givenFrom(
        (spellLeaves(g.source)?.leaves ?? []).filter((l) => l.rides || (g.around && l.what === "speed")),
        { personId: to.id, who: to.name, speed },
        g.by,
        g.source,
        undefined,
        { held: g.spell !== undefined },
      )
    : [];

/**
 * Whoever somebody in an area around its caster walks up to without leaving it: its caster, and everybody else who
 * stands in it. An Emanation is 15 feet about its caster, and nobody in it is far from anybody else in it. Nobody
 * for whoever cannot move, or stands in some other area as well, which they would have to get out of first.
 */
export function reachInside(world: WorldDb, storyId: number, personId: number): Set<number> {
  const lasting = lastingNow(world, storyId);
  const areas = standsIn(lasting, personId).filter((g) => g.out !== undefined);
  if (areas.length === 0 || areas.some((g) => !g.around) || vitalsNow(world, storyId, personId).speed <= 0) return new Set();
  let out: Set<number> | undefined;
  for (const g of areas) {
    const there = new Set<number>([g.by]);
    for (const x of lasting) if (x.what === "within" && x.by === g.by && x.source === g.source && x.personId !== personId) there.add(x.personId);
    out = out ? new Set([...out].filter((id) => there.has(id))) : there;
  }
  return out ?? new Set();
}

/**
 * Whether an area's saving throw was asked of them already in the turn that is on: as it began, on their way in, or
 * at the casting itself, where the spell asks it then too.
 */
export function savedThisTurn(world: WorldDb, storyId: number, personId: number, source: string): boolean {
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l.fight?.type === "turn" || l.fight?.type === "start") return false;
    if ((l.check?.personId === personId || (l.harms && l.book?.personId === personId)) && (l.label === beginsLabel(source) || l.label === entersLabel(source) || l.label === entersLabel(source, true))) return true;
    if (l.cast?.spell === source && l.cast.results.some((r) => r.targetId === personId && (r.save !== undefined || (r.book?.type === "damage" && ownDoes(source))))) return true;
  }
  return false;
}

/**
 * What is on somebody who has gone into an area after another. They stand in it as whoever it was cast around does,
 * nearer its edge: what it asks of them is the same. Where the area is around the one they came for, they stand in
 * it as anybody does who came into it. An area of a minute has for them only what it has left for whoever stood in
 * it already.
 */
const goneIn = (g: Given, me: { id: number; name: string }, need: number, after: number): Given => ({
  ...g,
  what: "within",
  personId: me.id,
  who: me.name,
  out: need,
  ...(g.until === "minute" ? { joins: after } : {}),
  ...(g.enters ? { enters: { ...g.enters, then: g.enters.then.map((t) => ({ ...t, personId: me.id, who: me.name })) } } : {}),
});

/**
 * Somebody walks up to strike another who stands in an area that stays, with a blow that does not reach them from
 * its edge: they go into it. spells/spell-descriptions/web: "The first time a creature enters the webs on a turn or
 * starts its turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the
 * webs or until it breaks free." The way in costs its feet, they stand in the area from then on, and the saving
 * throw is rolled at once, the first time in a turn.
 *
 * Null when the blow takes them into nothing. Otherwise the first of the lines that tell it, and `stopped` when the
 * saving throw failed: the blow is not struck by this asking, so that whoever failed can mend the roll, break free
 * or strike all the same, as they choose. A UserError when they cannot go in.
 */
export function walkIn(world: WorldDb, storyId: number, me: { id: number; name: string }, target: { id: number; name: string }, reach: number, opts: { writing: boolean }): { first: number; stopped?: DiceRoll } | null {
  const scene = world.currentScene(storyId);
  const fight = fightNow(world, storyId);
  if (!scene || !fight?.fighters.some((f) => f.personId === me.id)) return null;
  const ways = waysIn(world, storyId, me.id, target.id, reach);
  // Whoever cannot move walks up to nobody, which the attack itself says (docs/rulebook.md R106).
  const speed = vitalsNow(world, storyId, me.id).speed;
  if (ways.length === 0 || speed <= 0) return null;
  const held = holding(lastingNow(world, storyId), me.id);
  if (held.length > 0) throw new UserError(`${me.name} holds ${held.map((h) => h.who).join(" and ")}. Let go first: dragging somebody through ${areaOf(ways[0]!.source)} costs more than the app counts.`, 409);
  let first: number | undefined;
  const lines = (): number => world.listMessages(storyId).filter((m) => m.id >= first!).length;
  for (const g of ways) {
    const need = walkInFeet(g.out ?? 0, reach, g.flat);
    const paid = charge(world, storyId, me, ({ left, mine }) => {
      if (!mine) return { problem: "It is not their turn yet." };
      // A Champion's step after a Critical Hit is walked first, and is none of the turn's own feet.
      const have = feetLeft(left, speed);
      return have >= need ? { costs: [], feet: Math.max(0, need - stepFeet(left, speed)) } : { problem: tooFarIn(me.name, target.name, g.source, need, have, g.flat) };
    });
    const mine = goneIn(g, me, need, target.id);
    const tell: FightTell = { who: "", you: "", says: goesInWords(me.name, target.name, g.source, need, g.flat), moved: { personId: me.id, left: [], near: [target.id] }, into: { personId: me.id, by: g.by, source: g.source } };
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...(paid.spends ? { spends: paid.spends } : {}), gives: [mine, ...slowed(g, me, speed)] };
    const id = world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll }).id;
    first ??= id;
    // spells/spell-descriptions/spike-growth: "When a creature moves into or within the area, it takes 2d4 Piercing
    // damage for every 5 feet it travels." Whoever the way in brings down lies in it, and strikes nobody.
    if (g.walks && !walkHurt(world, storyId, mine, need).up) {
      const fell: FightTell = { who: "", you: "", says: fellIn(me.name, g.source) };
      const stopped: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell: fell };
      world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(fell), data: stopped });
      markTell(world, storyId, first, lines());
      return { first, stopped };
    }
    // spells/spell-descriptions/stinking-cloud: "Each creature that starts its turn in the Sphere". Coming into it
    // asks nothing of them.
    if (g.enters?.begins || savedThisTurn(world, storyId, me.id, g.source)) continue;
    const saved = areaSave(world, storyId, mine, { writing: opts.writing, entering: true });
    // A failure stops them where it leaves something on them (held in the webs, on the ground in the grease). The
    // damage of an area that only hurts stops nobody who is still on their feet after it.
    const fell = standingIn(world, storyId, me.id).standing.state !== "up";
    if (saved?.check && ((!saved.check.success && (saved.gives?.length ?? 0) > 0) || fell)) {
      markTell(world, storyId, first, lines());
      return { first, stopped: saved };
    }
  }
  return first === undefined ? null : { first };
}

/**
 * Whoever has an area around them walks up to strike somebody outside it, who is none of their own side: it comes
 * over them. spells/spell-descriptions/spirit-guardians: "whenever the Emanation enters a creature's space ... the
 * creature must make a Wisdom saving throw." "A creature makes this save only once per turn." They stand in it from
 * then on, beside its caster, and the saving throw is rolled at once, the first time in the turn that is on.
 *
 * Null when the blow brings the area over nobody. Otherwise the first of the lines that tell it, and `stopped` when
 * its damage put them down: the blow is not struck by this asking, and is theirs to strike still if they want it.
 */
export function comesOver(world: WorldDb, storyId: number, me: { id: number; name: string }, target: { id: number; name: string }, opts: { writing: boolean; walked?: boolean }): { first: number; stopped?: DiceRoll } | null {
  const scene = world.currentScene(storyId);
  const fight = fightNow(world, storyId);
  if (!scene || !fight?.fighters.some((f) => f.personId === me.id) || !fight.fighters.some((f) => f.personId === target.id)) return null;
  // `walked`: they went into some other area for this blow a moment ago, and stand beside them only since.
  if (!opts.walked && stanceNow(world, storyId).near.get(me.id)?.has(target.id)) return null;
  // Whoever cannot move walks up to nobody, which the attack itself says (docs/rulebook.md R106).
  if (vitalsNow(world, storyId, me.id).speed <= 0) return null;
  // On a map it comes over whoever its squares come over, as its caster walks (zones.ts).
  if (boardNow(world, storyId)) return null;
  let first: number | undefined;
  for (const e of lastingNow(world, storyId).filter((g) => g.what === "emanates" && g.personId === me.id)) {
    if (e.out === undefined || spared(world, storyId, e, target.id)) continue;
    if (lastingNow(world, storyId).some((g) => g.what === "within" && g.personId === target.id && g.by === me.id && g.source === e.source)) continue;
    if (standingIn(world, storyId, target.id).standing.state === "dead") continue;
    const theirs: Given = { ...e, what: "within", personId: target.id, who: target.name, out: e.out - AROUND_STEP, ...(e.enters ? { enters: { ...e.enters, then: e.enters.then.map((t) => ({ ...t, personId: target.id, who: target.name })) } } : {}) };
    // `into`: the lines that follow came of it, and go with it when it is taken back (fight.ts).
    const tell: FightTell = { who: "", you: "", says: comesOverWords(me.name, target.name, e.source), moved: { personId: me.id, left: [], near: [target.id] }, into: { personId: target.id, by: me.id, source: e.source } };
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, gives: [theirs, ...slowed(e, target, vitalsNow(world, storyId, target.id).speed)] };
    const id = world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll }).id;
    first ??= id;
    if (savedThisTurn(world, storyId, target.id, e.source)) continue;
    const saved = areaSave(world, storyId, theirs, { writing: opts.writing, entering: true });
    if (saved && standingIn(world, storyId, target.id).standing.state !== "up") return { first, stopped: saved };
  }
  return first === undefined ? null : { first };
}

// ---- an area that hurts whoever travels in it (docs/rulebook.md R119)

/**
 * The damage of a way through such an area, of `feet` of movement. spells/spell-descriptions/spike-growth: "When a
 * creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels." Each 5 feet are
 * damage of their own, in a line of their own: a spell they hold is kept or lost at each, and whoever is brought
 * down goes no farther. The dice are the caster's, and so is what is taken off them (docs/rulebook.md R105).
 *
 * `up`: they are on their feet at the end of the way.
 */
function walkHurt(world: WorldDb, storyId: number, g: Given, feet: number, on?: { from: number; of: number }): { up: boolean } {
  const walks = g.walks;
  const scene = world.currentScene(storyId);
  if (!walks || !scene) return { up: true };
  const times = walkTimes(walks, feet, g.flat);
  for (let n = 1; n <= times; n++) {
    const dice = Array.from({ length: walks.count }, () => dieOf(g.by, walks.sides));
    const feeble = lastingFeeble(lastingNow(world, storyId), g.by);
    const off = feeble ? dieOf(g.by, feebleDie(feeble)) : 0;
    const amount = Math.max(0, dice.reduce((a, b) => a + b, 0) - off);
    const why = [walksWhy(g.source, dice, walks, on ? on.from + n - 1 : n, on ? on.of : times), ...(feeble ? [feebleDamageWhy(feeble, off)] : [])];
    try {
      if (amount > 0) changeHitPoints(world, storyId, { personId: g.personId, action: "damage", amount, kind: walks.kind }, { writing: false, why, from: g.source });
      else {
        const tell: FightTell = { who: "", you: "", says: `${why.join(" ")} ${noHarm(g.who)}` };
        world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell } });
      }
    } catch (err) {
      // Whoever is dead already takes nothing more.
      if (!(err instanceof UserError)) throw err;
    }
    if (standingIn(world, storyId, g.personId).standing.state !== "up") return { up: false };
  }
  return { up: true };
}

/**
 * On a map (docs/rulebook.md R136): the damage of one square travelled in such an area, which is 5 feet of it. `nth`
 * of `of`: which of the way's squares in it this is. False when it brought them down.
 */
export function squareHurt(world: WorldDb, storyId: number, g: Given, nth: number, of: number): boolean {
  if (!g.walks) return true;
  const squares = Math.max(1, Math.floor(SQUARE_FEET / g.walks.per));
  // What a square of it costs in feet of movement, so that the count of the way without a map comes to the same.
  return walkHurt(world, storyId, g, SQUARE_FEET * (g.flat ? 1 : 2), { from: (nth - 1) * squares + 1, of: of * squares }).up;
}

/**
 * Whether a way of `feet` of movement through an area could bring somebody down: its damage at its most would leave
 * them no Hit Points. The app's own fighters do not take such a way (fight.ts); the player's side is not held back.
 */
export function couldFell(world: WorldDb, storyId: number, personId: number, g: Given, feet: number): boolean {
  if (!g.walks) return false;
  const s = standingIn(world, storyId, personId).standing;
  return walkWorst(g.walks, feet, g.flat) >= s.hp + s.temp;
}

// ---- getting out

/**
 * Somebody walks out of an area they stand in, in their own turn: `{ personId, by?, source?, dash? }`, whose spell
 * it is where they stand in more than one, and whether the Dash action may pay for the way where their feet do not.
 * Whoever they walk away from may strike as they go, as at anyone who leaves their reach.
 */
export function leaveArea(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = world.getPerson(whole(r.personId));
  if (!person) throw new UserError("Say who gets out.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const fight = fightNow(world, storyId);
  const me = fight?.fighters.find((f) => f.personId === person.id);
  if (!fight || !me) throw new UserError(`${person.name} is not in a fight. Outside one, tell it in the story.`, 409);
  // The app plays the other side's turns, and gets its own fighters out (walksOut).
  if (me.side !== "with") throw new UserError(`${person.name} is not on the player's side: the app plays their turn.`, 409);
  const by = whole(r.by);
  const source = typeof r.source === "string" ? r.source.trim() : "";
  const g = standsIn(lastingNow(world, storyId), person.id).find((x) => (Number.isNaN(by) || x.by === by) && (source === "" || x.source === source));
  if (!g) throw new UserError(notIn(person.name), 409);
  const state = standingIn(world, storyId, person.id).standing.state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and goes nowhere until they are on their feet again"}.`, 409);
  const walked = walkOut(world, storyId, fight, me, g, r.dash === true);
  if ("problem" in walked) throw new UserError(walked.problem, 409);
  return walked.roll;
}

/**
 * The app's own fighter gets out of what they stand in, when they can and nobody they fight stands within their
 * reach: with someone there they strike where they stand, and so nobody is left to strike at them as they go.
 * `dash`: with the Dash action where their feet alone do not take them out, which is for a turn that holds nothing
 * better to do with the action. True when they got out of something.
 */
export function walksOut(world: WorldDb, storyId: number, state: FightState, me: Fighter, dash: boolean): boolean {
  let out = false;
  for (const g of standsIn(lastingNow(world, storyId), me.personId)) {
    if (g.out === undefined) continue;
    // A way that could bring them down is not taken (docs/rulebook.md R119). On a map the squares of the way out say
    // what it could do (board.ts, R136).
    if (!boardNow(world, storyId) && couldFell(world, storyId, me.personId, g, g.out)) continue;
    const standing = standingView(world, storyId);
    const near = stanceNow(world, storyId).near.get(me.personId) ?? new Set<number>();
    // In an area around its caster, the caster and whoever else is in it are within a few steps: with one of them to
    // strike they stay, as with somebody within their reach.
    const inside = g.around ? reachInside(world, storyId, me.personId) : new Set<number>();
    const pressed = state.fighters.some((f) => f.side !== me.side && (near.has(f.personId) || inside.has(f.personId)) && standing.some((s) => s.personId === f.personId && canAct(s.standing)));
    if (pressed || holding(lastingNow(world, storyId), me.personId).length > 0) return out;
    try {
      if ("roll" in walkOut(world, storyId, state, me, g, dash)) out = true;
    } catch (err) {
      // What their turn does not hold is left, and they do what they can from where they stand.
      if (!(err instanceof UserError)) throw err;
    }
  }
  return out;
}

/**
 * What goes with somebody out of an area: everything it left on them, but for what a failed saving throw left "until
 * the end of the current turn", which is theirs in the cloud or out of it (Stinking Cloud).
 */
function goesWith(lasting: readonly Given[], personId: number, g: Given): Lift[] {
  const theirs = lasting.filter((x) => x.personId === personId && x.by === g.by && x.source === g.source);
  const stays = theirs.filter((x) => x.what !== "within" && x.until === "turn");
  return stays.length === 0 ? [{ personId, by: g.by, source: g.source }] : [...new Set(theirs.filter((x) => !stays.includes(x)).map((x) => x.what))].map((what) => ({ personId, by: g.by, source: g.source, what }));
}

/** The move itself, with the lines that tell it. A problem in words when they cannot make it. */
function walkOut(world: WorldDb, storyId: number, fight: FightState, me: Fighter, g: Given, dash: boolean): { roll: DiceRoll } | { problem: string } {
  const scene = world.currentScene(storyId);
  if (!scene) return { problem: "There is no scene for it." };
  const need = g.out ?? 0;
  const counted = countedConditions(world, storyId, me.personId);
  // "Your Speed is 0 and can't increase": whoever is held goes nowhere.
  const stuck = counted.find((c) => SPEED_ZERO.has(bookCondition(c.name)?.key ?? ""));
  const lasting = lastingNow(world, storyId);
  if (stuck) return { problem: heldIn(me.name, g.source, stuck.name.trim(), lasting.some((x) => x.personId === me.personId && x.breaks !== undefined)) };
  const held = holding(lasting, me.personId);
  // On a map the way out is walked over its squares like any other.
  if (boardNow(world, storyId)) {
    const roll = stepsOut(world, storyId, me.personId, g, dash);
    return roll ? { roll } : { problem: `${me.name} cannot get out of ${areaOf(g.source)} this turn.` };
  }
  if (held.length > 0) return { problem: `${me.name} holds ${held.map((h) => h.who).join(" and ")}. Let go first: dragging somebody through ${areaOf(g.source)} costs more than the app counts.` };
  const speed = vitalsNow(world, storyId, me.personId).speed;
  // The Dash action is an action: not for whoever can take none.
  const numbed = counted.some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  let free = 0;
  const paid = charge(world, storyId, { id: me.personId, name: me.name }, ({ left, mine }) => {
    if (!mine) return { problem: "It is not their turn yet." };
    // A Champion's step after a Critical Hit is walked first, and is none of the turn's own feet.
    free = stepFeet(left, speed);
    const feet = Math.max(0, need - free);
    const have = feetLeft(left, speed);
    if (have >= need) return { costs: [], feet };
    // spells/spell-descriptions/expeditious-retreat: "until the spell ends, you can take that action again as a Bonus
    // Action." While it is on them and their Bonus Action is there, that is what the Dash takes, and so it is for
    // whoever's own Bonus Action it is (src/shared/rulebook-quick.ts).
    const sprint = left.bonus && (lastingSprint(lasting, me.personId) || quickOf(sheetIn(world, storyId, me.personId)).dash);
    const more = (left.actions > 0 || sprint) && !numbed && feetLeft({ ...left, dashes: left.dashes + 1 }, speed) >= need;
    if (dash && more) return { costs: [sprint ? "bonus" : "action"], feet, dash: true };
    return { problem: tooFar(me.name, g.source, need, have, more, g.flat) };
  });
  const spends: Spends | undefined = paid.spends;
  const ran = spends?.dash === true;

  const stance = stanceNow(world, storyId);
  const beside = [...(stance.near.get(me.personId) ?? [])];
  const standing = standingView(world, storyId);
  const up = (id: number): boolean => standing.some((s) => s.personId === id && canAct(s.standing));
  const sideOf = (id: number): string | undefined => fight.fighters.find((f) => f.personId === id)?.side;
  // rules-glossary/rules-definitions/opportunity-attacks: "You can make an Opportunity Attack when a creature that you can see
  // leaves your reach". Not at whoever is Invisible or hidden, took the Disengage action, or walks a step that gives no opening.
  const unseen = counted.some((c) => bookCondition(c.name)?.key === "invisible") || stance.hidden.has(me.personId);
  // The other side's fighters are the app's, and go only when nobody stands there to strike (walksOut).
  // Nor does whoever cannot see them through the fog they stand in (docs/rulebook.md R116).
  const sees = (id: number): boolean => unseenNow(world, storyId, id, me.personId, { close: true, lasting }) === undefined;
  const open = me.side !== "with" || unseen || free > 0 || stance.slips.has(me.personId) ? [] : beside.filter((id) => sideOf(id) !== undefined && sideOf(id) !== me.side && up(id) && !stance.numb.has(id) && sees(id));

  const out = { personId: me.personId, by: g.by, source: g.source };
  const lifts = goesWith(lasting, me.personId, g);
  const write = (tell: FightTell, more: Pick<DiceRoll, "spends" | "lifts"> = {}): { id: number; roll: DiceRoll } => {
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...more };
    return { id: world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll }).id, roll };
  };
  const moved = { personId: me.personId, left: beside, near: [] };
  const says = leavesWords(me.name, g.source, need, ran, g.flat);
  if (open.length === 0 && !g.walks) return { roll: write({ who: "", you: "", says, moved, out }, { ...(spends ? { spends } : {}), lifts }).roll };

  // The blow comes "right before the creature leaves your reach": the feet are spent, and they are out only if they
  // are still on their feet after it.
  const first = write({ who: "", you: "", says: `${me.name} makes for the edge of ${areaOf(g.source)}.`, out }, spends ? { spends } : {});
  let stopped = false;
  for (const id of open) if (!stopped) stopped = opening(world, storyId, id, me.personId, me.name);
  // spells/spell-descriptions/spike-growth: "it takes 2d4 Piercing damage for every 5 feet it travels". The way out
  // is travelled after the blows at their back, and whoever it brings down is in the area still.
  const fell = !stopped && g.walks !== undefined && !walkHurt(world, storyId, g, need).up;
  const last = stopped ? write({ who: "", you: "", says: `${me.name} is brought down before they get out.` }) : fell ? write({ who: "", you: "", says: fellOut(me.name, g.source) }) : write({ who: "", you: "", says, moved }, { lifts });
  markTell(world, storyId, first.id, world.listMessages(storyId).filter((m) => m.id >= first.id).length);
  return { roll: last.roll };
}

// ---- a move a spell has somebody make (docs/rulebook.md R123)

/** The areas on the way of such a move: the ones it leaves, the nearest edge first, and the ones it goes into. */
export interface Way {
  outs: Given[];
  ins: Given[];
}

/**
 * What lies on the way of a move the app makes for somebody because a spell has them make it.
 * spells/spell-descriptions/command: "Flee. The target spends its turn moving away from you by the fastest available
 * means." Away from somebody, it leaves every area they stand in. "Approach. The target moves toward you by the
 * shortest and most direct route": up to `toId`, it leaves the areas that one does not stand in with them, and goes
 * into the ones that one stands in or has around them, unless its caster spares them.
 */
export function wayOf(world: WorldDb, storyId: number, meId: number, toId?: number): Way {
  const lasting = lastingNow(world, storyId);
  const mine = standsIn(lasting, meId).filter((g) => g.out !== undefined);
  const nearest = (areas: Given[]): Given[] => [...areas].sort((a, b) => (a.out ?? 0) - (b.out ?? 0));
  if (toId === undefined) return { outs: nearest(mine), ins: [] };
  const theirs = [...standsIn(lasting, toId).map(asMet), ...lasting.filter((g) => g.what === "emanates" && g.personId === toId)].filter((g) => g.out !== undefined);
  const same = (a: Given, b: Given): boolean => a.by === b.by && a.source === b.source;
  return {
    outs: nearest(mine.filter((g) => !theirs.some((t) => same(t, g)))),
    ins: theirs.filter((g) => !mine.some((m) => same(m, g)) && !spared(world, storyId, g, meId) && walkInFeet(g.out ?? 0, AROUND_STEP, g.flat) > 0),
  };
}

/**
 * The way, walked with the `feet` the move has: a line for every area on it. Out of an area costs what its own way
 * out costs; with too few feet left they stay in it, and the move ends there. rules-glossary/rules-definitions/
 * difficult-terrain: "every foot of movement in that space costs 1 extra foot." spells/spell-descriptions/
 * spike-growth: "When a creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it
 * travels": on the way out, on the way in, and for the feet travelled by whoever does not get out.
 *
 * Into an area after `to`, they stand in it from then on, and it asks of them what it asks of whoever enters it.
 * spells/spell-descriptions/spirit-guardians: "whenever a creature enters the Emanation or ends its turn there, the
 * creature must make a Wisdom saving throw." "A creature makes this save only once per turn."
 *
 * `through`: nothing on the way stopped them. `up`: they are on their feet after it.
 */
export function walkWay(world: WorldDb, storyId: number, me: { id: number; name: string }, way: Way, feet: number, to?: { id: number; name: string }): { through: boolean; up: boolean } {
  const scene = world.currentScene(storyId);
  if (!scene) return { through: false, up: true };
  const write = (tell: FightTell, more: Pick<DiceRoll, "gives" | "lifts"> = {}): void => {
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...more };
    world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll });
  };
  const up = (): boolean => standingIn(world, storyId, me.id).standing.state === "up";
  let rest = feet;
  for (const g of way.outs) {
    const need = g.out ?? 0;
    const out = { personId: me.id, by: g.by, source: g.source };
    const gets = rest >= need;
    if (g.walks && !walkHurt(world, storyId, g, gets ? need : rest).up) {
      write({ who: "", you: "", says: fellOut(me.name, g.source), out });
      return { through: false, up: false };
    }
    if (!gets) {
      write({ who: "", you: "", says: notOut(me.name, g.source, need, rest, g.flat), out });
      return { through: false, up: true };
    }
    write({ who: "", you: "", says: takenOut(me.name, g.source, need, g.flat), out }, { lifts: goesWith(lastingNow(world, storyId), me.id, g) });
    rest -= need;
  }
  if (!to) return { through: true, up: true };
  for (const g of way.ins) {
    const need = walkInFeet(g.out ?? 0, AROUND_STEP, g.flat);
    const into = { personId: me.id, by: g.by, source: g.source };
    if (rest < need) {
      write({ who: "", you: "", says: stopsShort(me.name, to.name, g.source, need, rest, g.flat), into });
      return { through: false, up: true };
    }
    rest -= need;
    const mine = goneIn(g, me, need, to.id);
    write({ who: "", you: "", says: goesInWords(me.name, to.name, g.source, need, g.flat), moved: { personId: me.id, left: [], near: [to.id] }, into }, { gives: [mine, ...slowed(g, me, vitalsNow(world, storyId, me.id).speed)] });
    if (g.walks && !walkHurt(world, storyId, mine, need).up) {
      write({ who: "", you: "", says: fellOnWay(me.name, to.name, g.source), into });
      return { through: false, up: false };
    }
    // spells/spell-descriptions/stinking-cloud: "Each creature that starts its turn in the Sphere". Coming into it
    // asks nothing of them.
    if (g.enters?.begins || savedThisTurn(world, storyId, me.id, g.source)) continue;
    try {
      areaSave(world, storyId, mine, { writing: false, entering: true });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
    if (!up()) return { through: true, up: false };
  }
  return { through: true, up: true };
}
