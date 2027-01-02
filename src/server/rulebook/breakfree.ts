// Breaking free of what a spell holds someone with, and what such a hold does to them as their turn begins, in a
// fight of a world played the Full way (src/shared/rulebook-breakfree.ts, docs/rulebook.md R106).
//
// The check is one dice line, made of the same parts as getting out of a grip (grapple.ts): whose check it was, what a
// success took off them, and the action it cost. It is asked for as one more thing done with the hands, so the line is
// made again, mended and taken back as those are.

import { mindBegins } from "./mind.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { LOCKPICKS, bondHolds, noKey, outSays, undoSays } from "../../shared/rulebook-bonds.ts";
import { BREAK_FREE, BREAK_FREE_ID, breakCame, breakRule, breakSure, breakTries, endsFor, failsWhy, midst, mundane, notTheirSide, pullCame, pullTries, startsCame, startsLabel, startsWhy } from "../../shared/rulebook-breakfree.ts";
import { useSaveLine, type UseRoll } from "../../shared/rulebook-classes.ts";
import { outCame, outTries, stingWhy } from "../../shared/rulebook-engulf.ts";
import { ledBy } from "../../shared/rulebook-fight.ts";
import { BURNING } from "../../shared/rulebook-fire.ts";
import { WOUND } from "../../shared/rulebook-wound.ts";
import { feebleDie, feebleDamageWhy, lastingFeeble, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, bookCondition } from "../../shared/rulebook-play.ts";
import { damageTypeFrom, eventLine } from "../../shared/rulebook-full.ts";
import { castingOf, heldLine, type Held } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { areaBegins } from "./area.ts";
import { climbsByItself } from "./swallow.ts";
import { clingsBegins } from "./clings.ts";
import { sentAway } from "./away.ts";
import { apart, beginRoll, dieOf, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, changeHitPoints, hurtNow, requireFull, rollCheckNow, sceneIds, standingIn, standingNow } from "./full.ts";
import { withPacks } from "../../shared/rulebook-packs.ts";
import { thingKey } from "../../shared/rulebook-goods.ts";
import { SLIP_FEET, UNBOUND, unboundOf } from "../../shared/rulebook-wards.ts";
import { packFor } from "./goods.ts";
import { bestWay, roll, slips, toldToFree, type RollWay } from "./grapple.ts";
import { sheetIn } from "./shape.ts";
import { actsBegin } from "./acts.ts";
import { spellEvents } from "./hold.ts";
import { mapAim } from "./attack.ts";
import { countedConditions } from "./light.ts";
import { lastingNow, pay, turnLeftNow } from "./stance.ts";
import { ravesBegins } from "./raves.ts";
import { regrows } from "./traits.ts";
import { nearbyBegins } from "./nearby.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Whether they have what picks a lock: among their belongings, or on their sheet where nobody ever wrote those down. */
function picksLocks(world: WorldDb, storyId: number, personId: number): boolean {
  const pack = packFor(world, personId);
  return pack.kept ? withPacks(pack.things).some((t) => t.count > 0 && thingKey(t.name) === thingKey(LOCKPICKS.name)) : sheetIn(world, storyId, personId).tools.includes(LOCKPICKS.id);
}

type TheRoll = { kind: "save" | "check"; dc: number; against: string; ways: RollWay[] };
/**
 * What it takes of somebody to end a hold, on themself or on somebody beside them: no roll, a roll, of which they take the
 * likeliest there is, or a thing they do not have.
 */
function takesOf(world: WorldDb, storyId: number, personId: number, hold: Given): { sure: true } | { problem: string } | TheRoll {
  const own = personId === hold.personId;
  const rule = breakRule(hold.source);
  const bond = rule.bond;
  if (breakSure(hold.source, own) || (bond && !own && hold.by === personId)) return { sure: true };
  if (bond) {
    const lock = bond.lock && picksLocks(world, storyId, personId) ? [bond.lock] : [];
    const ways = [...(own ? bond.ways : []), ...lock].map((w): RollWay => ({ ability: w.ability, skill: w.skill, dc: w.dc, ...(w.tool ? { tool: w.tool } : {}) }));
    return ways.length > 0 ? { kind: "check", dc: hold.breaks!, against: "", ways } : { problem: noKey(bond, world.getPerson(personId)?.name ?? "") };
  }
  const tries = rule.tries;
  const plain = hold.what === "attached" || midst(hold) || rule.is !== undefined;
  return { kind: tries?.kind ?? "check", dc: hold.breaks!, against: tries ? hold.what : plain ? "" : "restrained", ways: [tries ? { ability: tries.ability, skill: tries.skill ?? "" } : { ability: "str", skill: "athletics" }] };
}

/** How likely somebody is to end a hold with one action: what the app's own fighters weigh it by (think.ts). */
export function freeChance(world: WorldDb, storyId: number, person: { id: number; name: string }, hold: Given): number {
  const takes = takesOf(world, storyId, person.id, hold);
  return "sure" in takes ? 1 : "problem" in takes ? 0 : bestWay(world, storyId, person, takes.kind, takes.dc, takes.against, hold.by, takes.ways).chance;
}

/**
 * Somebody takes their action to break what a spell holds them with, or holds somebody beside them with where the
 * spell lets another try: a Strength (Athletics) check against the caster's spell save DC.
 * `{ personId, targetId, does: "break", by?, source? }`: who tries, who is held (themselves when left out), and whose
 * spell it is where more than one holds them.
 */
export function breakFree(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  const held = r.targetId === undefined || r.targetId === null ? person : world.getPerson(whole(r.targetId));
  if (!scene || !person || !held) throw new UserError("Say who breaks free, and who is held.", 404);
  const here = sceneIds(world, storyId);
  for (const p of person.id === held.id ? [person] : [person, held]) if (!here.includes(p.id)) throw new UserError(`${p.name} is not in the scene.`);
  const on = lastingNow(world, storyId);
  const by = whole(r.by);
  const source = typeof r.source === "string" ? r.source.trim() : "";
  const hold = endsFor(on, person.id, held.id).find((g) => (Number.isNaN(by) || g.by === by) && (source === "" || g.source === source));
  const rule = breakRule(hold?.source ?? "");
  const bond = rule.bond;
  // What a spell holds someone with is kept by a fight's lines, and it is a turn's action that breaks it. A rope holds
  // them outside one as well (docs/rulebook.md R270).
  const fight = fightNow(world, storyId);
  const fighters = fight?.fighters ?? [];
  if (fight || !bond) for (const p of person.id === held.id ? [person] : [person, held]) if (!fighters.some((f) => f.personId === p.id)) throw new UserError(`${p.name} is not in a fight. Outside one, tell it in the story, and a check settles it.`, 409);
  if (!hold) throw new UserError(`Nothing holds ${held.name} that an action of theirs ends.`, 409);
  if (person.id !== held.id) {
    if (!rule.others) throw new UserError(`${hold.source} is broken free of by whoever it holds, and by nobody for them.`, 409);
    // "The target or a creature within reach of it": a map knows how far apart they are. With none the app keeps who
    // stands within reach of an enemy, not of a friend, so asking for it is the player's word that they stand there.
    // Whoever tied somebody up undoes it themself when they like, whatever side they are on.
    if (!(bond && hold.by === person.id) && fighters.find((f) => f.personId === person.id)?.side !== fighters.find((f) => f.personId === held.id)?.side) throw new UserError(notTheirSide(person.name, held.name), 409);
    // And "a creature within 5 feet of the cube", where it is a thing they are in the middle of (docs/rulebook.md R235).
    const into = midst(hold) ? world.getPerson(hold.by) : undefined;
    const far = mapAim(world, storyId, person.id, into ?? held, { span: "" }, "melee");
    if (far?.problem) throw new UserError(far.problem, 409);
  }

  const state = standingNow(world, storyId, person.id).state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  const free = (success: boolean): Lift[] => (success ? on.filter((g) => g.personId === held.id && g.by === hold.by && g.source === hold.source && g.what !== "within").map((g) => ({ personId: held.id, what: g.what, by: g.by, source: g.source })) : []);
  // spells/spell-descriptions/freedom-of-movement: "the target can spend 5 feet of movement to automatically escape from
  // nonmagical restraints, such as manacles" (docs/rulebook.md R270).
  if (person.id === held.id && unboundOf(on, person.id) && mundane(hold.source)) {
    noTape();
    const says = `${person.name} slips out of ${rule.is ?? `the ${hold.source.toLowerCase()}`}: ${UNBOUND}, for ${SLIP_FEET} feet of movement.`;
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { personId: person.id, who: person.name, action: BREAK_FREE_ID, name: BREAK_FREE, spent: [], notes: [] }, ...slips(world, storyId, person), lifts: free(true) };
    writeRoll(world, { storyId, sceneId: scene.id, text: says, data });
    return data;
  }
  const takes = takesOf(world, storyId, person.id, hold);
  if ("problem" in takes) throw new UserError(takes.problem, 409);

  beginRoll("grab", raw);
  // A companion does it at a word from whoever it serves, as it gets out of a grip (docs/rulebook.md R79).
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  const paid = holder
    ? toldToFree(world, storyId, holder, person)
    : pay(world, storyId, person, "action");
  // Something that clings comes off whole, and a Stirge with no roll at all (docs/rulebook.md R222).
  const puller = hold.what === "attached" ? (world.getPerson(hold.by)?.name ?? "") : "";
  // And whoever is in the middle of something comes out of it whole (docs/rulebook.md R235).
  const into = midst(hold) ? (world.getPerson(hold.by)?.name ?? "") : "";
  // Whoever undoes a rope, a chain or manacles has it in hand.
  const gains = (success: boolean): Pick<DiceRoll, "goods"> => (success && bond && person.id !== held.id ? { goods: { personId: person.id, who: person.name, things: [{ name: bond.name, count: 1 }], copper: 0 } } : {});
  if ("sure" in takes) {
    const use: UseRoll = { personId: person.id, who: person.name, action: BREAK_FREE_ID, name: BREAK_FREE, spent: [], notes: [] };
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...gains(true), lifts: free(true) };
    writeRoll(world, { storyId, sceneId: scene.id, text: bond ? `${undoSays(bond, person.name, held.name, false)} ${breakCame(held.name, hold.source, true, false)}` : `${pullTries(person.name, held.name, puller)} ${pullCame(held.name, puller, true)}`, data });
    return data;
  }
  const tries = rule.tries;
  const check = roll(world, storyId, person, takes.kind, takes.dc, takes.against, hold.by, takes.ways);
  /** Which of the ways out of a rope, a chain or manacles it was. */
  const way = bond && [...bond.ways, ...(bond.lock ? [bond.lock] : [])].find((w) => w.skill === check.skill && w.dc === check.dc);
  // "On a success, the spell ends": whoever cast it holds it no longer, and the line says so as one let go does.
  const caster = world.getPerson(hold.by);
  const ends = check.success && rule.ends === true && castingOf(spellEvents(world, storyId), hold.by).holding === hold.source;
  const stopped: Held | undefined = ends ? { personId: hold.by, who: caster?.name ?? "", spell: hold.source, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] } : undefined;
  // Everything that casting left on them goes with it, but not where they stand: free of the webs' hold, they are in
  // the webs still (src/shared/rulebook-area.ts).
  const lifts = free(check.success);
  const use: UseRoll = { personId: person.id, who: person.name, action: BREAK_FREE_ID, name: tries?.button ?? BREAK_FREE, spent: [], notes: [], saves: [check] };
  // "Each failed check deals 1 Piercing damage to the trapped creature": in the check's own line, so a roll that is mended takes it back.
  const bites = rule.fails && !check.success ? hurtNow(world, storyId, held.id, rule.fails.amount, damageTypeFrom(rule.fails.kind) ?? "", { from: hold.source }) : null;
  if (bites) use.results = [bites];
  const bitten = bites ? ` ${failsWhy(hold.source, rule.fails!)} ${eventLine(bites.book, bites.stood)}${bites.held ? ` ${heldLine(bites.held)}` : ""}` : "";
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...gains(check.success), ...(lifts.length > 0 ? { lifts } : {}), ...(stopped ? { held: stopped } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${tries ? tries.says(person.name) : into ? outTries(person.name, held.name, into) : puller ? pullTries(person.name, held.name, puller) : way ? (way.how === "picks" ? undoSays(bond!, person.name, held.name, true) : outSays(bond!, person.name, way.how)) : breakTries(person.name, held.name, hold.source)} ${useSaveLine(check, ABILITY_NAME[check.ability])} ${tries ? tries.came(held.name, check.success) : into ? outCame(held.name, into, check.success) : puller ? pullCame(held.name, puller, check.success) : bond && !check.success ? bondHolds(bond) : breakCame(held.name, hold.source, check.success, rule.ends === true)}${bitten}`, data });
  if (hold.stings && person.id !== held.id) stungBy(world, storyId, person, hold);
  return data;
}

/**
 * What reaching into something costs whoever does it: "the puller takes 10 (3d6) Acid damage", whether or not anybody
 * comes out. A line of its own after the check, and what the thing does, so "Take it back" takes both off.
 */
function stungBy(world: WorldDb, storyId: number, person: { id: number; name: string }, g: Given): void {
  const { count, sides, kind, plus = 0 } = g.stings!;
  apart(() => {
    const dice = Array.from({ length: count }, () => dieOf(g.by, sides));
    changeHitPoints(world, storyId, { personId: person.id, action: "damage", amount: dice.reduce((a, b) => a + b, plus), kind }, { writing: false, why: [stingWhy(g.source, dice, sides)], began: true, from: g.source });
  });
}

/**
 * A turn has just begun: what lasts on whoever it is, and on whoever acts in their turn, does what it does at that
 * moment. Ensnaring Strike: "While Restrained, the target takes 1d6 Piercing damage at the start of each of its turns."
 * Each is a line of its own after the one that handed them the turn, and is the app's doing: `began` says so.
 */
export function turnBegins(world: WorldDb, storyId: number): void {
  const fight = fightNow(world, storyId);
  if (!fight) return;
  for (const personId of [fight.turn, ...ledBy(fight, fight.turn).map((f) => f.personId)]) {
    // "At the start of each of the monster's turns, roll 1d6": what it used up may be there again (acts.ts; docs/rulebook.md R225).
    actsBegin(world, storyId, personId);
    // What clings to somebody hurts them as its own turn begins (clings.ts; docs/rulebook.md R222).
    clingsBegins(world, storyId, personId);
    // And a Troll's wounds close, or it dies of them (traits.ts; docs/rulebook.md R239).
    regrows(world, storyId, personId);
    // And a golem that is Bloodied may go berserk (raves.ts; docs/rulebook.md R250).
    ravesBegins(world, storyId, personId);
    // And what whoever is near somebody goes through for it, a Ghast's stench or a Barbed Devil's hide (nearby.ts; docs/rulebook.md R241).
    nearbyBegins(world, storyId, personId);
    // And a companion climbs out of what swallowed it, once that is dead (swallow.ts; docs/rulebook.md R234).
    if (personId !== fight.turn) climbsByItself(world, storyId, personId);
    for (const g of lastingNow(world, storyId).filter((x) => x.personId === personId && x.starts !== undefined && !(x.what === "lays" || x.what === "emanates" || x.safe))) {
      hurtAtStart(world, storyId, g);
      // Searing Smite: "the target takes 1d6 Fire damage and then makes a Constitution saving throw."
      try {
        saveAtStart(world, storyId, g, { writing: false });
      } catch (err) {
        // Whoever is no longer in the scene rolls nothing, and the turn goes on.
        if (!(err instanceof UserError)) throw err;
      }
    }
    // What rules a mind does what it does as their turn begins (mind.ts).
    mindBegins(world, storyId, personId);
    // Web: "starts its turn there, it must succeed on a Dexterity saving throw" (area.ts).
    areaBegins(world, storyId, personId);
  }
  // spells/spell-descriptions/prismatic-spray, the violet ray: "makes a Wisdom saving throw at the start of your next turn."
  const fights = new Set(fight.fighters.map((f) => f.personId));
  for (const g of lastingNow(world, storyId)) {
    // It comes as the turn of whoever cast it does, or with the next turn of anybody when theirs will not come again.
    if (!g.banishes || (g.by !== fight.turn && fights.has(g.by) && standingIn(world, storyId, g.by).standing.state === "up")) continue;
    if (standingIn(world, storyId, g.personId).standing.state === "dead") continue;
    try {
      const line = rollCheckNow(
        world,
        storyId,
        { personId: g.personId, kind: "save", ability: g.banishes.ability, dc: g.banishes.dc, label: g.source, against: [g.what] },
        {
          writing: false,
          began: true,
          spell: true,
          lifts: () => [{ personId: g.personId, what: g.what, by: g.by, source: g.source }],
          comes: (success) => [success ? `${g.who} sees again.` : `${g.who} is thrown onto another plane, and is gone from here.`],
        },
      );
      if (line.check?.success === false) sentAway(world, storyId, g.personId);
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
  }
}

/**
 * The saving throw that follows the damage of a turn's beginning, in a line of its own after it: a check's line like
 * any other, so it is mended and thrown again as one. spells/spell-descriptions/searing-smite: "On a failed save, the
 * spell continues. On a successful save, the spell ends." A success takes off them everything that casting left.
 * Null where nothing asks for one, or whoever would make it is dead.
 */
function saveAtStart(world: WorldDb, storyId: number, g: Given, opts: { writing: boolean }): DiceRoll | null {
  const save = g.starts?.save;
  if (!save || standingIn(world, storyId, g.personId).standing.state === "dead") return null;
  const mark = { by: g.by, source: g.source };
  return rollCheckNow(
    world,
    storyId,
    // `started` stays with what was asked for, so the line is made again as what it was (startAgain).
    { personId: g.personId, kind: "save", ability: save.ability, dc: save.dc, label: startsLabel(g.source), started: mark },
    {
      writing: opts.writing,
      // The app's doing after the turn was handed over: "Take it back" passes over its line.
      began: true,
      spell: true,
      lifts: (success) => (success ? [{ personId: g.personId, by: g.by, source: g.source }] : []),
      comes: (success) => [startsCame(g.who, g.source, success)],
    },
  );
}

/**
 * That saving throw, made again from what was asked for (lasting.ts `checkAgain`): the line it takes the place of is
 * gone by now, so what it was for is on them once more. Null when the request was no such roll, or nothing of the
 * kind is on them any longer.
 */
export function startAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }): DiceRoll | null {
  const r = (request && typeof request === "object" ? request : {}) as { personId?: unknown; started?: { by?: unknown; source?: unknown } };
  const mark = r.started;
  if (!mark || typeof mark !== "object") return null;
  const g = lastingNow(world, storyId).find((x) => x.personId === whole(r.personId) && x.by === mark.by && x.source === mark.source && x.starts?.save !== undefined);
  return g ? saveAtStart(world, storyId, g, opts) : null;
}

function hurtAtStart(world: WorldDb, storyId: number, g: Given): void {
  const scene = world.currentScene(storyId);
  const starts = g.starts;
  if (!scene || !starts) return;
  // The dice are the caster's, and so is what is taken off them (docs/rulebook.md R105).
  const dice = Array.from({ length: starts.count }, () => dieOf(g.by, starts.sides));
  // A fire's damage is its own, and nobody's who lit it (docs/rulebook.md R219).
  const fire = g.what === "burning";
  // And what a wound takes is no damage, of nobody's: whoever has no Hit Points left has none to lose (docs/rulebook.md R262).
  const bled = g.what === "bleeding";
  if (bled && standingNow(world, storyId, g.personId).hp <= 0) return;
  const name = fire ? BURNING : bled ? WOUND : g.source;
  const feeble = fire || bled ? undefined : lastingFeeble(lastingNow(world, storyId), g.by);
  const off = feeble ? dieOf(g.by, feebleDie(feeble)) : 0;
  const amount = Math.max(0, dice.reduce((a, b) => a + b, starts.plus ?? 0) - off);
  const why = [startsWhy(name, dice, starts.sides, starts.plus), ...(feeble ? [feebleDamageWhy(feeble, off)] : [])];
  try {
    if (amount > 0) changeHitPoints(world, storyId, { personId: g.personId, action: "damage", amount, kind: starts.kind }, { writing: false, why, began: true, from: name, bled });
    else writeRoll(world, { storyId, sceneId: scene.id, text: `${why.join(" ")} It does ${g.who} no harm.`, data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, began: true, tell: { who: "", you: "", says: `${why.join(" ")} It does ${g.who} no harm.` } } });
  } catch (err) {
    // Whoever is dead already, or no longer in the scene, takes nothing, and the turn goes on.
    if (!(err instanceof UserError)) throw err;
  }
}
