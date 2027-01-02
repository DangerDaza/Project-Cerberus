// Playing by the rule book, the Full way: what someone has left of their
// class's features part way through a story.
//
// None of it is stored. It is read back from the story's own lines in order:
// each use spends, each rest brings back, and a fight's end or a new scene
// ends what was switched on. This file is kept small and apart from using a
// feature itself, because a rest, an attack and a casting each need to know
// how things stand.

import { flightOf, goesBy } from "../../shared/rulebook-aloft.ts";
import { ENDURE, GIANT, GIVEN_INSPIRATION, INSPIRATION, RESIST, backWords, classStateOf, leftOf, resourcesOf, usesOf, type ClassState, type Resource, type UseEvent, type UseState } from "../../shared/rulebook-classes.ts";
import { PAGE } from "../../shared/rulebook-page.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { DAMAGE_TYPES, enduredBy, vitalsOf, type BookEvent, type DamageType, type Stood, type Vitals } from "../../shared/rulebook-full.ts";
import { inAura } from "./wards.ts";
import { SPEED_ZERO, lastingAmount, lastingBase, lastingLeast, lastingResists, rolledIn, type Given } from "../../shared/rulebook-lasting.ts";
import { swallowedIn } from "../../shared/rulebook-swallow.ts";
import { bodyOf } from "../../shared/rulebook-possess.ts";
import { outside, walksThere } from "../../shared/rulebook-wards.ts";
import { clingsTo } from "../../shared/rulebook-clings.ts";
import { SHIELD_BONUS, armorNamed, trainingOf } from "../../shared/rulebook-armor.ts";
import { SPARED } from "../../shared/rulebook-hits.ts";
import { hitsOf } from "./hits.ts";
import { OWN, ownGiven, ownStates, type Purse } from "../../shared/rulebook-subplay.ts";
import { INCAPACITATING, abilityModifier, bookCondition, tiredFeet } from "../../shared/rulebook-play.ts";
import { hoursBetween } from "../../shared/time.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { selfIn } from "./curses.ts";
import { countedConditions } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { silencedNow } from "./hush.ts";
import { depthsNow } from "./water.ts";
import { swimsAsWalks } from "../../shared/rulebook-gills.ts";
import { lastingNow, openingNow } from "./stance.ts";
import { shrinks } from "./tilts.ts";

/** Everything that changed what anyone has left of their class's features in a story, in the order it happened. */
export function useEvents(world: WorldDb, storyId: number): UseEvent[] {
  const events: UseEvent[] = [];
  // What lasts a number of hours, by who has it on: a Druid's Wild Shape (src/shared/rulebook-shape.ts).
  const hours = new Map<number, { on: string; hours: number; since: string; rests: number }>();
  // Whose turn it is, so that a turn that begins because somebody left the fight is seen to begin.
  let whose: number | null = null;
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") {
      whose = null;
      events.push({ type: "scene" });
      continue;
    }
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (!d) continue;
    if (d.fight?.type === "start") events.push({ type: "fight-start" });
    if (d.fight && "turn" in d.fight && (d.fight.type === "turn" || (d.fight.type === "leave" && d.fight.turn !== whose))) events.push({ type: "turn", personId: d.fight.turn });
    if (d.fight && "turn" in d.fight) whose = d.fight.turn;
    // Whoever threw a d20 has used up what waited for their next roll.
    for (const personId of rolledIn(d)) events.push({ type: "rolled", personId });
    if (d.use) {
      // classes/barbarian/barbarian-class-features/level-11-relentless-rage: "your Hit Points instead change to a number
      // equal to twice your Barbarian level". They never lay at 0, so the Rage the blow would have ended is still on.
      const stoodUp = d.use.action === "relentless-rage" && d.use.saves?.[0]?.success === true;
      const on = d.use.on ?? (stoodUp ? "rage" : undefined);
      events.push({ type: "use", personId: d.use.personId, spent: d.use.spent, ...(on ? { on } : {}), ...(d.use.off ? { off: d.use.off } : {}) });
      if (d.use.lasts && d.use.on) hours.set(d.use.personId, { on: d.use.on, ...d.use.lasts, rests: 0 });
    }
    for (const o of d.own ?? []) events.push({ type: "use", personId: o.personId, spent: o.spent, ...(o.on ? { on: o.on } : {}), ...(o.off ? { off: o.off } : {}) });
    // Heroic Inspiration, spent on a die of this line.
    if (d.inspired) events.push({ type: "use", personId: d.inspired.personId, spent: [{ id: INSPIRATION, by: 1 }] });
    // What mending a roll of theirs cost: a use of Indomitable, a Focus Point (rulebook-mend.ts).
    if (d.mended?.spent) events.push({ type: "use", personId: d.mended.by ?? d.mended.personId, spent: [d.mended.spent] });
    // A Goliath's gift that went with a hit of theirs.
    if (d.gift) events.push({ type: "use", personId: d.gift.personId, spent: [{ id: GIANT, by: 1 }] });
    // An Orc's Relentless Endurance is spent by the blow it answered, wherever that blow came from.
    const blows: { book?: BookEvent; stood?: Stood }[] = [d, ...(d.cast?.results ?? []), ...(d.rest?.results ?? []), ...(d.use?.results ?? [])];
    for (const b of blows) {
      // dragonborn, Draconic Flight: "until you retract the wings (no action required) or have the Incapacitated condition".
      if (b.book && b.stood?.before.state === "up" && b.stood.after.state !== "up") events.push({ type: "use", personId: b.book.personId, spent: [], off: "draconic-flight" });
      // A name on a Warlock's page is answered first, and spends the page's magic: their own Relentless Endurance is kept.
      const by = b.book?.type === "damage" && b.stood ? enduredBy(b.stood.before, b.book) : null;
      if (b.book?.type === "damage" && by === "page") events.push({ type: "use", personId: b.book.page!.by, spent: [{ id: PAGE, by: 1 }] });
      if (b.book?.type === "damage" && by === "own") events.push({ type: "use", personId: b.book.personId, spent: [{ id: ENDURE, by: 1 }] });
      // Down at 0 Hit Points is Unconscious, and so Incapacitated: a Rage, a Beast's shape and the like end with it.
      if (b.book && b.stood && b.stood.before.state === "up" && b.stood.after.state !== "up") events.push({ type: "out", personId: b.book.personId, unconscious: true });
    }
    // The same of a condition a line of the fight left on someone that keeps them from acting.
    for (const g of d.gives ?? []) if (INCAPACITATING.has(g.what)) events.push({ type: "out", personId: g.personId, unconscious: g.what === "unconscious" });
    if (d.rest) for (const personId of d.rest.people) events.push({ type: "rest", personId, kind: d.rest.kind });
    // What somebody who rested with them gave them as it ended: Heroic Inspiration, there to be used once.
    for (const r of d.rest?.results ?? []) if (r.heart) events.push({ type: "use", personId: r.personId, spent: [{ id: INSPIRATION, by: -1 }] });
    for (const r of d.rest?.results ?? []) if (r.recovered) events.push({ type: "use", personId: r.personId, spent: r.recovered.spent });
    // "A Short Rest is a 1-hour period of downtime" (rules-glossary/rules-definitions/short-rest): each one is an hour
    // of what lasts by the hour, whatever the story's clock says.
    if (d.rest?.kind === "short") {
      for (const personId of d.rest.people) {
        const h = hours.get(personId);
        if (h && ++h.rests >= h.hours) {
          events.push({ type: "use", personId, spent: [], off: h.on });
          hours.delete(personId);
        }
      }
    }
    if (d.fight && (d.fight.type === "end" || (d.fight.type === "leave" && d.fight.over))) events.push({ type: "fight-end" });
  }
  // And by the story's clock, where it tells the hour both then and now.
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  for (const [personId, h] of hours) {
    const gone = hoursBetween(h.since, clock);
    if (gone !== null && gone >= h.hours) events.push({ type: "use", personId, spent: [], off: h.on });
  }
  return events;
}

/** The dice that uses of a subclass of the world's own kept for someone since a Long Rest, those that nothing has drawn yet, by the use. */
export function keptDice(world: WorldDb, storyId: number, personId: number): Record<string, number[]> {
  const kept: Record<string, number[]> = {};
  for (const m of world.listMessages(storyId)) {
    const d = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
    if (d?.rest?.kind === "long" && d.rest.people.includes(personId)) for (const id of Object.keys(kept)) delete kept[id];
    const use = d?.use;
    if (use?.personId !== personId || !use.action.startsWith(OWN)) continue;
    if (use.dice) kept[use.action.slice(OWN.length)] = [...use.dice];
    const from = use.drew ? kept[use.drew.from] : undefined;
    if (use.drew && from) {
      if (use.drew.all) from.length = 0;
      else if (from.includes(use.drew.n)) from.splice(from.indexOf(use.drew.n), 1);
    }
  }
  return kept;
}

/** What one person has spent and switched on, now. Nothing for someone whose sheet names no class. */
export function usesNow(world: WorldDb, storyId: number, personId: number, events = useEvents(world, storyId)): { state: UseState; resources: Resource[]; cls: ClassState } | null {
  const cls = classStateOf(selfIn(world, storyId, personId));
  if (!cls) return null;
  const own = resourcesOf(cls);
  // Whoever is no Human counts Heroic Inspiration once somebody has given it to them.
  const given = !own.some((r) => r.id === INSPIRATION) && events.some((e) => e.type === "use" && e.personId === personId && e.spent.some((x) => x.id === INSPIRATION && x.by < 0));
  const resources = given ? [...own, GIVEN_INSPIRATION] : own;
  return { state: usesOf(events, personId, resources, ownStates(cls)), resources, cls };
}

/**
 * What somebody whose sheet names no class has to go by for what they carry: their scores and their Proficiency Bonus,
 * and nothing to spend. A healing potion, a flask and first aid ask for no class (docs/rulebook.md R266).
 */
export function handsNow(world: WorldDb, storyId: number, personId: number): { state: UseState; resources: Resource[]; cls: ClassState } {
  const sheet = selfIn(world, storyId, personId);
  return { state: usesOf([], personId, []), resources: [], cls: { cls: "", level: 1, sub: false, scores: sheet.scores, proficiency: sheet.proficiency } };
}

/** What someone has to pay with now for something of a subclass of the world's own. */
export function purseNow(world: WorldDb, storyId: number, personId: number): { cls: ClassState; purse: Purse } | null {
  const now = usesNow(world, storyId, personId);
  if (!now) return null;
  return { cls: now.cls, purse: { left: leftOf(now.resources, now.state), on: now.state.on, ...(hitsOf(world, storyId).used(personId).includes(SPARED) ? { spared: true } : {}) } };
}

/** Whether something a feature switches on is on for someone now: "rage", "innate-sorcery", "sacred-weapon", "wild-shape". */
export function isOn(world: WorldDb, storyId: number, personId: number, id: string, events?: UseEvent[]): boolean {
  return usesNow(world, storyId, personId, events)?.state.on.includes(id) ?? false;
}

/**
 * How much higher somebody's Hit Point maximum is now from what lasts on them (Aid; "hp-max",
 * src/shared/rulebook-lasting.ts), or lower, as a number under 0 (a Specter's Life Drain). `vitalsNow` has it in its
 * `hpMax` already. Whoever works out a standing hands it to `standingOf` as well, since they began the story without
 * it (`standingIn` in full.ts does).
 */
export const hpRaised = (world: WorldDb, storyId: number, personId: number): number => moved(vitalsOf(selfIn(world, storyId, personId)).hpMax, lastingNow(world, storyId), personId);
/** It never goes under 1: whoever lost that much is at 0 Hit Points by the same blow. */
const moved = (own: number, on: readonly Given[], personId: number): number => Math.max(1 - own, lastingAmount(on, personId, "hp-max"));

/**
 * Someone's defences as they stand now: the sheet's, and what a feature that
 * is switched on adds. A raging Barbarian has "Resistance to Bludgeoning,
 * Piercing, and Slashing damage" (classes/barbarian/barbarian-class-features/level-1-rage);
 * a Monk's Superior Defense is "Resistance to all damage except Force damage"
 * (classes/monk/monk-class-features/level-18-superior-defense); and a Fiend
 * Patron Warlock's Fiendish Resilience is Resistance to the one type they
 * chose (classes/warlock/warlock-subclass-fiend-patron/level-10-fiendish-resilience).
 */
export function vitalsNow(world: WorldDb, storyId: number, personId: number, events?: UseEvent[], /** Their Speed as it is with nobody holding them: what slips a grip goes by it. */ ungripped = false): Vitals {
  const mine = ownVitals(world, storyId, personId, events, ungripped);
  // "it uses the possessed target's Speed" (monsters-a-z/ghost): on its feet or its wings, as that body can move now.
  const body = bodyOf(lastingNow(world, storyId), personId);
  if (!body) return mine;
  const { fly: _fly, swim: _swim, afoot: _afoot, ...rest } = mine;
  const { speed, fly, swim, afoot } = vitalsNow(world, storyId, body.personId, events, ungripped);
  return { ...rest, speed, ...(fly ? { fly } : {}), ...(swim ? { swim } : {}), ...(afoot !== undefined ? { afoot } : {}) };
}

function ownVitals(world: WorldDb, storyId: number, personId: number, events: UseEvent[] | undefined, ungripped: boolean): Vitals {
  // In a Beast's form the Armor Class, the Speed and what is resisted are the Beast's (shape.ts).
  const sheet = sheetIn(world, storyId, personId, events);
  const vitals = vitalsOf(sheet);
  const now = usesNow(world, storyId, personId, events);
  const on = now?.state.on ?? [];
  const given = lastingNow(world, storyId);
  const own = ownGiven(now?.cls, openingNow(world, storyId) ? [...on, "opening"] : on);
  // spells/spell-descriptions/mage-armor: "the target's base AC becomes 13 plus its Dexterity modifier", and "The spell
  // ends early if the target dons armor": with armor on the sheet it counts for nothing. A Shield is no armor, and
  // still adds its 2. Where the sheet's own Armor Class is higher (a Barbarian's Unarmored Defense), that one stands.
  const base = lastingBase(given, personId);
  const unarmored = base > 0 && !armorNamed(sheet.worn?.armor ?? "") ? base + abilityModifier(sheet.scores.dex) + (sheet.worn?.shield && trainingOf(sheet).shield ? SHIELD_BONUS : 0) : 0;
  // spells/spell-descriptions/barkskin: "the target has an Armor Class of 17 if its AC is lower than that", whatever
  // else it comes to.
  const ac = Math.max(Math.max(vitals.ac, own.acLeast, unarmored) + own.ac + lastingAmount(given, personId, "ac"), lastingLeast(given, personId));
  const more = new Set<DamageType>(own.resist);
  if (on.includes("rage")) for (const kind of ["Bludgeoning", "Piercing", "Slashing"] as const) more.add(kind);
  if (on.includes("superior-defense")) for (const kind of DAMAGE_TYPES) if (kind !== "Force") more.add(kind);
  for (const id of on) {
    const kind = id.startsWith(RESIST) ? DAMAGE_TYPES.find((t) => t === id.slice(RESIST.length)) : undefined;
    if (kind) more.add(kind);
  }
  // What a spell left on them: Protection from Energy, Protection from Poison, Stoneskin (src/shared/rulebook-lasting.ts).
  for (const name of lastingResists(inAura(world, storyId, given), personId)) {
    const kind = DAMAGE_TYPES.find((t) => t === name);
    if (kind) more.add(kind);
  }
  // rules-glossary/rules-definitions/petrified-condition: "You have Resistance to all damage."
  if (countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === "petrified")) for (const kind of DAMAGE_TYPES) more.add(kind);
  // character-origins/character-species/species-descriptions/goliath, Large Form: "your Speed increases by 10 feet".
  // "Your Speed is 0 and can't increase": Grappled, Restrained, and whoever cannot move at all.
  const counted = countedConditions(world, storyId, personId);
  // "Its Speed becomes 0, it can't benefit from any bonus to its Speed, and it moves with the target." (a Darkmantle; docs/rulebook.md R222)
  // Whoever has been swallowed is Restrained while whoever did it lives, and crawls out by their own feet after (R234).
  const held = (outside(given, personId) && !swallowedIn(given, personId) && !walksThere(given, personId)) || clingsTo(given, personId)?.ties === "only" || counted.some((c) => SPEED_ZERO.has(bookCondition(c.name)?.key ?? "") && !(ungripped && bookCondition(c.name)?.key === "grappled"));
  // rules-glossary/rules-definitions/exhaustion-condition: "Your Speed is reduced by a number of feet equal to 5
  // times your Exhaustion level." Never below 0 (the line that answers).
  const tired = tiredFeet(counted.map((c) => c.name));
  // A Water Elemental that took Cold damage is slower for a turn (tilts.ts; docs/rulebook.md R241).
  const chills = traitOf(sheetIn(world, storyId, personId), "chills");
  const stiff = chills && shrinks(world, storyId, personId) ? chills.does.feet : 0;
  const walks = vitals.speed + (on.includes("large-form") ? 10 : 0) + own.speed + lastingAmount(given, personId, "speed") - tired - stiff;
  // rules-glossary/rules-definitions/fly-speed. They go by whichever takes them farther, on the ground or off it
  // (docs/rulebook.md R236). Held, they have wings still, and no feet to go on them.
  // Nobody flies on a ground that is under water whole, and over deep water whoever goes on wings is not in it (R284).
  const depth = depthsNow(world, storyId).get(personId);
  const flight = depth === "under" ? undefined : flightOf(given, personId, vitals.fly, on, vitals.speed, walks - vitals.speed);
  const by = goesBy(walks, flight);
  const sunk = depth !== undefined && !by.wings;
  const swims = Math.max(0, (vitals.swim ?? 0) > 0 ? vitals.swim! + walks - vitals.speed : 0, swimsAsWalks(sheet, given, personId) ? walks : 0);
  const swim = held ? 0 : swims;
  const speed = held ? 0 : sunk && swims > 0 ? swims : by.speed;
  // playing-the-game/combat/underwater-combat/fire-resistance: "Anything underwater has Resistance to Fire damage".
  const doused = sunk && !more.has("Fire") && !vitals.resist.includes("Fire");
  if (sunk) more.add("Fire");
  const added = [...more].filter((kind) => !vitals.resist.includes(kind));
  const fly = flight && { ...flight, feet: held ? 0 : flight.feet };
  const afoot = held ? 0 : by.afoot;
  // "Any creature or object entirely inside the Sphere has Immunity to Thunder damage" (Silence; docs/rulebook.md R268).
  const quiet = !vitals.immune.includes("Thunder") && silencedNow(world, storyId).has(personId);
  const weak = own.vulnerable.filter((kind) => !vitals.vulnerable.includes(kind));
  // spells/spell-descriptions/aid: "Each target's Hit Point maximum and current Hit Points increase by 5 for the duration."
  // And a Specter's Life Drain takes from it.
  const hpMax = vitals.hpMax + moved(vitals.hpMax, given, personId);
  return added.length > 0 || quiet || weak.length > 0 || speed !== vitals.speed || ac !== vitals.ac || hpMax !== vitals.hpMax || fly || vitals.fly || sunk || swim !== (vitals.swim ?? 0)
    ? { ...grounded(vitals), hpMax, ac, speed, ...(fly ? { fly } : {}), ...(swim > 0 ? { swim } : {}), ...(sunk ? { sunk: true as const } : {}), ...(doused ? { doused: true as const } : {}), ...(afoot !== speed ? { afoot } : {}), resist: [...vitals.resist, ...added], ...(quiet ? { immune: [...vitals.immune, "Thunder" as const] } : {}), vulnerable: [...vitals.vulnerable, ...weak] }
    : vitals;
}

/** Somebody's vitals without the special Speeds, which are worked out as they are now. */
const grounded = ({ fly: _fly, swim: _swim, ...rest }: Vitals): Vitals => rest;

/** What a rest brings back of someone's class features, in words for the player's screen. */
export function restBrings(world: WorldDb, storyId: number, personId: number, kind: "short" | "long", events?: UseEvent[]): string[] {
  const now = usesNow(world, storyId, personId, events);
  return now ? backWords(now.resources, now.state, kind) : [];
}
