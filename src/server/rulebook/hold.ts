// Playing by the rule book, the Full way: spell slots, uses and Concentration
// as they stand part way through a story.
//
// None of it is stored. It is read back from the story's own lines in order,
// like Hit Points and a fight, so Undo and a swapped reply need nothing more.
// This file is kept small and apart from casting itself, because damage from
// any quarter (an attack, the Hit Points panel, another spell) can break
// someone's Concentration.

import { rollLean } from "./lean.ts";
import { classStateOf, levelIn, stateIn } from "../../shared/rulebook-classes.ts";
import type { Standing } from "../../shared/rulebook-full.ts";
import { META_WORDS } from "../../shared/rulebook-metamagic.ts";
import { incapacitated, planCheck, type RollLean } from "../../shared/rulebook-play.ts";
import { isMark } from "../../shared/rulebook-held.ts";
import { shownIn, spoilt, unsettledWhy, type Given } from "../../shared/rulebook-lasting.ts";
import { heldFor, roundsHeld, timeIsUp } from "../../shared/rulebook-minute.ts";
import { readiedOf } from "../../shared/rulebook-ready.ts";
import { SMITE } from "../../shared/rulebook-strikes.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { castingOf, concentrationDc, heldSpells, type CastingState, type Held, type HeldSpell, type SpellEvent } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { selfIn } from "./curses.ts";
import { bookDice, countedConditions } from "./light.ts";
import { dieOf } from "./dice.ts";
import { checkFor, evenOut } from "./throw.ts";
import { d4sNow, lastingNow, linesNow } from "./stance.ts";
import { spellNamed } from "./library.ts";
import { ownPoint } from "../../shared/rulebook-subplay.ts";
import { sheetIn } from "./shape.ts";
import { standingNow } from "./full.ts";

/**
 * Everything that changed anyone's spellcasting in a story, in the order it happened. A new scene ends all
 * Concentration. So does the last one under a held spell showing themselves, where the spell's words end it with that
 * (spells/spell-descriptions/invisibility: "The spell ends early immediately after the target makes an attack roll,
 * deals damage, or casts a spell"): nobody is left for it to be held on.
 */
export function spellEvents(world: WorldDb, storyId: number): SpellEvent[] {
  const events: SpellEvent[] = [];
  // By caster: who is still under the spell they hold, of those whose own doings end it for them.
  const unseen = new Map<number, Set<number>>();
  // And what one other thing of their own ends as well (Vanish: "or uses Consume Life").
  const spoils: Given[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") {
      events.push({ type: "scene" });
      unseen.clear();
      continue;
    }
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (!d) continue;
    const from = events.length;
    if (unseen.size > 0) {
      // Before the line's own casting: a spell cast by whoever was hidden is a new one, and is theirs to hold.
      const shown = [...shownIn(d), ...spoils.filter((g) => spoilt(g, d)).map((g) => g.personId)];
      for (const [by, under] of unseen) {
        const before = under.size;
        for (const id of shown) under.delete(id);
        if (under.size === 0 && before > 0) events.push({ type: "lost", personId: by });
      }
    }
    if (d.cast) {
      const c = d.cast;
      const heightened = c.meta?.find((m) => m.id === "heightened-spell")?.on?.[0];
      events.push({
        type: "cast",
        personId: c.personId,
        spell: c.spell,
        how: c.how,
        slot: c.slot,
        concentration: c.concentration,
        on: [...new Set(c.results.map((r) => r.targetId))],
        ...(c.recalled ? { recalled: true as const } : {}),
        ...(c.choice ? { choice: c.choice } : {}),
        ...(c.meta?.some((m) => m.id === "extended-spell") ? { extended: true as const } : {}),
        ...(heightened !== undefined ? { heightened } : {}),
      });
      for (const r of c.results) if (r.held && !r.held.kept) events.push({ type: "lost", personId: r.held.personId });
      // A spell that ended as it was cast is held by nobody, and what its caster held before it is gone all the same.
      if (c.over) events.push({ type: "lost", personId: c.personId });
    }
    if (d.held && !d.held.kept) events.push({ type: "lost", personId: d.held.personId });
    // A spell ended on one of those it was on (Dispel Magic) goes on for the others; ended on the last of them, it is held no longer.
    for (const x of d.lifts ?? []) if (x.what === undefined && x.by !== undefined && x.source) events.push({ type: "off", personId: x.by, spell: x.source, from: x.personId });
    for (const personId of d.stops ?? []) events.push({ type: "lost", personId });
    // classes/warlock/eldritch-invocation-options/eldritch-smite: "you can expend a Pact Magic spell slot". The hit's own line keeps that it was.
    if (d.attack?.hit && d.attack.extras?.includes(SMITE)) events.push({ type: "slots", personId: d.attack.personId, level: 0, by: 1, pact: true });
    if (d.rest) {
      for (const personId of d.rest.people) events.push({ type: "rest", personId, kind: d.rest.kind, ...(d.rest.results.some((r) => r.personId === personId && r.awake) ? { awake: true as const } : {}) });
      // What Arcane Recovery or Natural Recovery gave back as it ended.
      for (const r of d.rest.results) for (const x of r.recovered?.slots ?? []) events.push({ type: "slots", personId: r.personId, level: x.level, by: x.by, pact: false });
    }
    // A class feature that trades in spell slots, or hurt someone who was holding a spell.
    if (d.use) {
      for (const x of d.use.slots ?? []) events.push({ type: "slots", personId: d.use.personId, level: x.level, by: x.by, pact: x.pact === true });
      for (const r of d.use.results ?? []) if (r.held && !r.held.kept) events.push({ type: "lost", personId: r.held.personId });
      // A Harpy's song is no spell, and is concentrated on like one (docs/rulebook.md R242). So is a Darkmantle's darkness, and a wisp's being out of sight (R249).
      if (d.use.sings) events.push({ type: "cast", personId: d.use.personId, spell: d.use.sings, how: "will", slot: 0, concentration: true, on: [...new Set((d.gives ?? []).filter((g) => g.what === "lured" || g.what === "invisible").map((g) => g.personId))] });
    }
    // Whose held spell the line ended or replaced has nobody under it any more; then come those it put under one.
    for (const e of events.slice(from)) if (e.type === "lost" || (e.type === "rest" && e.kind === "long" && !e.awake) || (e.type === "cast" && e.concentration && e.how !== "again")) unseen.delete(e.personId);
    for (const g of d.gives ?? []) if (g.shows && g.spell !== undefined) {
      unseen.set(g.by, (unseen.get(g.by) ?? new Set<number>()).add(g.personId));
      if (g.spoils !== undefined) spoils.push(g);
    }
  }
  return events;
}

/** Every spell held with Concentration now, with whom it is on and what was chosen with it (src/shared/rulebook-held.ts). */
export function heldNow(world: WorldDb, storyId: number, events = spellEvents(world, storyId)): HeldSpell[] {
  return heldSpells(events, isMark);
}

/**
 * Whoever can act no longer holds no spell any longer (docs/rulebook.md R242). rules-glossary/rules-definitions/
 * concentration: "Your Concentration ends if you have the Incapacitated condition or you die." A blow that takes them
 * down says so itself (`holdCheck`); this is for whatever else does it: a stunning strike, a spell that holds them, a
 * word that kills, a card given by hand.
 */
export function settleHolds(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  for (const h of heldSpells(spellEvents(world, storyId))) {
    const up = standingNow(world, storyId, h.by).state === "up";
    if (up && !incapacitated(countedConditions(world, storyId, h.by).map((c) => c.name))) continue;
    const tell: FightTell = { who: "", you: "", says: holdsNoMore(world.getPerson(h.by)?.name ?? "", h.spell) };
    world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, stops: [h.by] } satisfies DiceRoll });
  }
}
const holdsNoMore = (who: string, spell: string): string => `${who} can keep their mind on nothing now, and ${spell} ends.`;

/**
 * Whose held spell has run its time as a fight hands over the turn with this event, the newest of all and not yet in
 * the story (docs/rulebook.md R204).
 */
export function timesUp(world: WorldDb, storyId: number, fight: NonNullable<DiceRoll["fight"]>): { personId: number; who: string; spell: string; words: string }[] {
  const held = heldSpells(spellEvents(world, storyId));
  if (held.length === 0) return [];
  const lines = linesNow(world, storyId);
  const { by, turn } = roundsHeld([...lines, { fight }]);
  const waiting = readiedOf(lines);
  return held.flatMap((h) => {
    // A readied spell has not begun: what it does lasts from when it is let go of (src/shared/rulebook-ready.ts).
    if (waiting.get(h.by)?.with.kind === "spell") return [];
    const entry = spellNamed(h.spell);
    const length = entry ? heldFor(entry, h.slot, h.extended) : null;
    const rounds = by.get(h.by);
    if (!length || rounds === undefined || !timeIsUp(rounds, length.rounds, turn.includes(h.by))) return [];
    return [{ personId: h.by, who: world.getPerson(h.by)?.name ?? "", spell: h.spell, words: length.words }];
  });
}

/** A lean with the Advantage Extended Spell gives on keeping the spell it was used on. */
const steadied = (lean: RollLean, spell: string): RollLean => (spell ? { ...lean, better: [...lean.better, META_WORDS.steadier(spell)] } : lean);

/** What the throw to keep Concentration says when a Warlock's Eldritch Mind gives it Advantage. */
export const ELDRITCH_MIND = "Eldritch Mind: Advantage on a Constitution saving throw to keep Concentration.";

/** One person's spell slots spent, castings made today and Concentration, now. */
export function castingNow(world: WorldDb, storyId: number, personId: number, events = spellEvents(world, storyId)): CastingState {
  return castingOf(events, personId);
}

/**
 * What becomes of someone's Concentration when something happens to their Hit
 * Points (rules-glossary/rules-definitions/concentration). Down or dead, it
 * ends with no roll. Hurt and still up, they make a Constitution saving throw
 * against 10 or half the damage taken, whichever is higher. Nothing is
 * returned for someone who is concentrating on nothing, or was not hurt.
 */
export function holdCheck(
  world: WorldDb,
  storyId: number,
  person: { id: number; name: string },
  taken: number,
  after: Pick<Standing, "state">,
  events = spellEvents(world, storyId),
  /** What the blow itself puts on this saving throw before any line keeps it: a Staggering Blow's Disadvantage. */
  worse: readonly string[] = [],
  /** Who did the damage, when somebody did. */
  by?: number,
): Held | undefined {
  const spell = castingOf(events, person.id).holding;
  if (!spell) return undefined;
  // classes/sorcerer/metamagic-options/extended-spell: "If the affected spell requires Concentration, you have
  // Advantage on any saving throw you make to maintain that Concentration."
  const extended = heldSpells(events).some((h) => h.by === person.id && h.spell === spell && h.extended);
  const base = { personId: person.id, who: person.name, spell };
  if (after.state !== "up") return { ...base, why: "fell", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] };
  if (taken <= 0) return undefined;
  // classes/ranger/ranger-class-features/level-13-relentless-hunter: "Taking damage can't break your Concentration on Hunter's Mark."
  const theirs = classStateOf(selfIn(world, storyId, person.id));
  if (levelIn(theirs, "ranger") >= 13 && spell.replace(/\u2019/g, "'").toLowerCase() === "hunter's mark") return undefined;
  // classes/warlock/eldritch-invocation-options/eldritch-mind: "You have Advantage on Constitution saving throws that
  // you make to maintain Concentration."
  const mind = (stateIn(theirs, "warlock")?.picks?.invocations ?? []).includes("eldritch-mind");
  const leant = steadied(rollLean(world, storyId, person.id, { kind: "save", ability: "con", holds: true }), extended ? spell : "");
  const breaks = by !== undefined && by !== person.id ? ownPoint(classStateOf(sheetIn(world, storyId, by)), "breaks") : "";
  const against = [...worse, ...unsettledWhy(lastingNow(world, storyId), person.id), ...(breaks ? [`${breaks}: Disadvantage.`] : [])];
  const lean = against.length > 0 ? { ...leant, worse: [...leant.worse, ...against] } : leant;
  const plan = planCheck(
    sheetIn(world, storyId, person.id),
    countedConditions(world, storyId, person.id).map((c) => c.name),
    { kind: "save", ability: "con", skill: "", lean: mind ? { ...lean, better: [...lean.better, ELDRITCH_MIND] } : lean, advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false },
  );
  const dc = concentrationDc(taken);
  // It is a saving throw: Bless adds its d4, and Bane takes one off.
  if (!plan.fails && !plan.succeeds) {
    const d4 = d4sNow(world, storyId, person.id, (sides) => dieOf(person.id, sides), { kind: "hold" });
    plan.extra += d4.plus;
    plan.because.push(...d4.because);
  }
  evenOut(world, storyId, person.id, plan);
  const thrown = checkFor(world, storyId, person.id, plan, dc, { kind: "save", ability: "con", spares: 0 });
  return {
    ...base,
    why: "damage",
    mode: plan.mode,
    dice: thrown.dice,
    bonus: plan.modifier + plan.proficiency + plan.extra,
    penalty: plan.penalty,
    dc,
    kept: thrown.success,
    because: [...plan.because, ...thrown.notes],
  };
}
