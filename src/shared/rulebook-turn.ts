// What is left of a turn: playing-the-game/combat/your-turn, "you can move a distance up to your Speed and take one
// action", one Bonus Action when something gives them one, and one Reaction until their next turn begins
// (docs/rulebook.md R53).
//
// Nothing of it is counted by hand. Every line of a fight that costs something carries what it cost, and what is left is
// read back from those lines, so Undo gives it back with the line.

import { mistWhy } from "./rulebook-forms.ts";
import { confusedWhy, cowedWhy } from "./rulebook-mind.ts";
import { martialArtsEnded } from "./rulebook-armor.ts";
import { classStateOf, attacksOf } from "./rulebook-classes.ts";
import { commandLeft, commandWhy, onlyRuns } from "./rulebook-command.ts";
import { UNARMED, type Attack, type AttackRoll } from "./rulebook-attack.ts";
import type { CastRoll, Held } from "./rulebook-spells.ts";
import { isCrossbow, loads, masteryOf, pactWeaponIs, weaponOf } from "./rulebook-mastery.ts";
import { holds, mostWith, readMultiattack, type Combination } from "./rulebook-multiattack.ts";
import { lastingOf, pinned, type Given, type LastingLine } from "./rulebook-lasting.ts";
import { takingHold } from "./rulebook-proof.ts";
import { ownAttacks, ownBolts, ownBonusStrike, ownCantrip, ownWarcast } from "./rulebook-subplay.ts";
import { turnTakers, type FightEvent } from "./rulebook-fight.ts";
import type { Sheet } from "./rulebook-play.ts";
import { usesOf } from "./rulebook-acts.ts";
import { classLevel } from "./rulebook-multi.ts";
import type { LegendDone } from "./rulebook-legends.ts";

/**
 * One thing a line cost whoever did it.
 * - "action", and "magic" for one that Action Surge cannot pay for
 * - "attack": one attack of the Attack action, which is begun with the first
 * - "strike": one of the Unarmed Strikes that Flurry of Blows gives
 * - "given": the one attack that a Rampage gives, with the attack it names (rulebook-rushes.ts)
 * - "nick" and "horde": the one attack more a turn that the second of two Light weapons, or a Hunter's Horde Breaker, gives
 * - "cleave": the one attack more a turn that Cleave gives, against somebody beside who was hit
 * - "haste": the one attack that the action Haste gives is for
 * - "slot": a spell slot was spent, and one is the most a turn may spend
 */
export type Cost = "action" | "magic" | "bonus" | "reaction" | "attack" | "strike" | "given" | "nick" | "horde" | "cleave" | "haste" | "slot" | "parting";

export interface Spends {
  personId: number;
  costs: Cost[];
  /** On a first "attack": how many the Attack action holds. */
  attacks?: number;
  /** This "attack" begins another Attack action, though the last one still held some: a Loading weapon shoots again only with a new one. */
  fresh?: true;
  /** On an "attack" with a Light weapon: which, for it allows one more with a different one as a Bonus Action. */
  light?: string;
  /** On an "attack" that is part of a Multiattack: which attack it was. */
  with?: string;
  /** Feet moved, and whether the Dash action was taken. */
  feet?: number;
  dash?: boolean;
  /** Their Speed is 0 until the turn ends: Steady Aim. */
  still?: boolean;
  /** What it gave: an action (Action Surge), Unarmed Strikes (Flurry of Blows), an action spell for a Bonus Action (Quickened Spell), half their Speed to move (Tactical Shift), and
   * the same at once and with no opening for anyone (`step`: Remarkable Athlete). `feet`: so many feet to move on top of
   * their Speed (a Troll's Charge). `blow`: one attack with the attack of this name (a gnoll's Rampage). `prowl`: all
   * of their Speed at once and with no opening for anyone, and the Hide action after it (a Weretiger's Prowl). */
  gives?: { action?: number; attacks?: number; strikes?: number; quick?: boolean; half?: boolean; step?: boolean | "whole"; prowl?: true; feet?: number; blow?: string };
  /**
   * What it had a companion do in this turn: strike so often, run, or something else, with its action or with its own
   * Bonus Action. `reaction`: a familiar's attack in place of one of its Warlock's, which takes the familiar's Reaction
   * and nothing else of it (src/shared/rulebook-familiar.ts).
   */
  to?: { personId: number; strikes?: number; dash?: true; bonus?: true; reaction?: true };
}

/**
 * A ward turned an attack or a spell from whoever it was aimed at (spells/spell-descriptions/sanctuary: "must succeed
 * on a Wisdom saving throw or either choose a new target or lose the attack or spell"). The line that says so has
 * cost what the attack or the spell costs; made at somebody else next, it is the same one and costs nothing more.
 */
export interface Turned {
  personId: number;
  who: string;
  targetId: number;
  target: string;
  /** What warded them, and whose it is. */
  source: string;
  by: number;
  kind: "attack" | "spell";
  /** The attack's name on the sheet, or the spell's. */
  name: string;
  /** For a spell: the level it was cast at, which it still has at somebody else. */
  slot?: number;
}

/** The three things a turn holds besides a Reaction. */
export type TurnThing = "move" | "action" | "bonus";

export interface TurnLeft {
  /** They have taken an action this turn. */
  acted: boolean;
  /**
   * They are held to one of the three on their turns (a Paladin's Abjure Foes), by what; which they have had this
   * turn; and the turn as it stood before the other two were taken out of it.
   */
  one?: { source: string; had: TurnThing[]; plain: TurnLeft; two?: true };
  /**
   * They are held to an action or a Bonus Action on their turns, not both, and to one attack with an Attack action
   * (Slow), by what; and the turn as it stood before that was taken out of it.
   */
  /** `each`: an Attack action of theirs still holds as many attacks as it does. */
  slow?: { source: string; plain: TurnLeft; each?: true };
  /**
   * They follow a one-word command this turn (Command), by what and which word; and the turn as it stood before
   * everything was taken out of it.
   */
  told?: { source: string; word: string; plain: TurnLeft };
  /**
   * They can take no action and no Bonus Action this turn (Stinking Cloud), by what; and the turn as it stood before
   * those were taken out of it.
   */
  none?: { source: string; plain: TurnLeft };
  /**
   * They can take no Bonus Action this turn (Confusion), or no action but the Dodge they are taking already (Bestow
   * Curse): why, and the turn as it stood before that was taken out of it.
   */
  less?: { why: string; bars: "bonus" | "action"; plain: TurnLeft };
  actions: number;
  /** Attacks left of an Attack action that has begun. */
  attacks: number;
  /** The attacks a Multiattack that has begun has held so far. Empty when the action is no Multiattack. */
  multi: string[];
  bonus: boolean;
  reaction: boolean;
  /** Opportunity Attacks made without it, and how many more can be: a Hydra's Reactive Heads (rulebook-heads.ts). */
  parted?: number;
  extra?: number;
  /** An action went on magic: whatever Action Surge gives is not for another. */
  magic: boolean;
  slot: boolean;
  strikes: number;
  /** The attack a Rampage gave one more of, by its name. Empty when none is left. */
  blow: string;
  quick: boolean;
  /** The Light weapon they attacked with this turn, by the attack's name, and whether they attacked at all. */
  light: string;
  attacked: boolean;
  /** Whom they attacked last this turn, and with what. */
  last: { targetId: number; name: string } | null;
  /** The Loading weapons shot in the Attack action that is on, by the attack's name. */
  shot: string[];
  nick: boolean;
  horde: boolean;
  /** Who was hit this turn with a weapon that has Cleave, and with which attack; and whether the attack it gives was made. */
  cleave: { targetId: number; name: string } | null;
  cleaved: boolean;
  /** They got up from the ground as the turn began, which takes half their Speed. */
  gotUp: boolean;
  /** How many feet that took, where it is not half of the Speed they go by: whoever has wings gets up on their feet. */
  rose?: number;
  /** Someone keeps Haste on them: their Speed is doubled, and `haste` is the action it gives, still there. */
  hasted: boolean;
  haste: boolean;
  feet: number;
  dashes: number;
  /** Times half their Speed was given on top of it, and whether their Speed is 0 for the rest of the turn. */
  halves: number;
  /** Feet they were given on top of their Speed. */
  more: number;
  still: boolean;
  /** The last thing they did was a Critical Hit that lets them move half their Speed at once, or the start of a prowl, which is all of it. "whole": all of it, and no prowl (a Seahorse's Bubble Dash). */
  step: boolean | "whole";
  /** They prowl: nothing but walking since it began, so that the Hide action is theirs for nothing more (docs/rulebook.md R257). */
  prowls?: "begins" | "goes";
  /** The last thing they did took their Bonus Action and was not Step of the Wind: what a Monk's Fleet Step follows. */
  justBonus: boolean;
  /** Who hurt them from close by while their Reaction was there, for a Barbarian's Retaliation. `late`: their own turn began since. */
  hurtBy: number[];
  /** Whose melee attack missed them while their Reaction was there: what a riposte answers. It passes as `hurtBy` does. */
  missedBy: number[];
  late: boolean;
  /** Their Reaction was unused when their own turn began: it can still answer a blow from right before it. */
  kept: boolean;
  /**
   * A ward turned their last attack or spell, and it can still go to somebody else: which it was, and from whom it was
   * turned. Gone with their next attack or casting, and with the turn.
   */
  turned?: { kind: Turned["kind"]; name: string; from: number[]; slot?: number };
  /** They act for a Legendary Action alone: which, and what it holds still, a spell or an action of theirs; the share of their Speed they may go and whether that gives nobody an opening, or the feet they may be gone to at once. */
  legend?: Pick<LegendDone, "name" | "spell" | "act" | "part" | "quiet" | "flees" | "lands">;
}

/** What a Legendary Action holds besides one attack, which is `TurnLeft.blow`, and why nothing else is in it (docs/rulebook.md R252). */
export const legendWhy = (l: NonNullable<TurnLeft["legend"]>): string => `${l.name} is a Legendary Action, and holds no more than its own words say.`;

const FRESH: TurnLeft = { acted: false, actions: 1, attacks: 0, multi: [], bonus: true, reaction: true, magic: false, slot: false, strikes: 0, blow: "", quick: false, light: "", attacked: false, last: null, shot: [], nick: false, horde: false, cleave: null, cleaved: false, gotUp: false, hasted: false, haste: false, feet: 0, dashes: 0, halves: 0, more: 0, still: false, step: false, justBonus: false, hurtBy: [], missedBy: [], late: false, kept: true };

/** What takes an action, or is part of one that begins with it. */
const ACTION_COSTS: ReadonlySet<Cost> = new Set(["action", "magic", "haste", "attack"]);

// ---- held to one of the three ----------------------------------------------------------------
// classes/paladin/paladin-class-features/level-9-abjure-foes: "While Frightened in this way, a target can do only one
// of the following on its turns: move, take an action, or take a Bonus Action." (docs/rulebook.md R98)

/** Which of the three the turn has had. Getting up from the ground is moving: it takes half their Speed. */
export const thingsHad = (left: TurnLeft): TurnThing[] => [...(left.feet > 0 || left.gotUp ? (["move"] as const) : []), ...(left.acted ? (["action"] as const) : []), ...(left.bonus ? [] : (["bonus"] as const))];

/**
 * Which of the three a line would take. An attack that follows from what the turn has had already (a strike a Flurry
 * gave, a Nick, a Cleave) is part of that, and takes none.
 */
export const thingsOf = (s: { costs: readonly Cost[]; feet?: number }): TurnThing[] => [...((s.feet ?? 0) > 0 ? (["move"] as const) : []), ...(s.costs.some((c) => ACTION_COSTS.has(c)) ? (["action"] as const) : []), ...(s.costs.includes("bonus") ? (["bonus"] as const) : [])];

/** The turn of someone held to one of the three: once one is had, the other two are not there. A Reaction is none of them. */
function heldToOne(plain: TurnLeft, source: string, had: TurnThing[] = thingsHad(plain), two = false): TurnLeft {
  // Where a Bonus Action is none of them, one they had before is not what their turn went to.
  if (two) had = had.filter((x) => x !== "bonus");
  const one = { source, had, plain, ...(two ? { two: true as const } : {}) };
  if (had.length === 0) return { ...plain, one };
  const moved = had.includes("move");
  const acted = had.includes("action");
  const bonus = had.includes("bonus");
  return {
    ...plain,
    // No action, or no other: the attacks of an Attack action that has begun are part of it.
    actions: 0,
    haste: false,
    ...(moved || bonus ? { attacks: 0 } : {}),
    ...(moved || acted ? { bonus: false, quick: false } : {}),
    ...(moved ? { strikes: 0 } : {}),
    ...(acted || bonus ? { still: true } : {}),
    one,
  };
}

/** Why the turn of someone held to one of the three does not hold this. `takes`: what the line asked for would take. */
export function oneWhy(one: NonNullable<TurnLeft["one"]>, takes: readonly TurnThing[] = []): string {
  const head = one.two ? `${one.source}: on their turn they can move or take an action, and not both` : `${one.source}: on their turn they can only move, take an action or take a Bonus Action, one of the three`;
  const had = one.had[0];
  if (had === undefined) return takes.length > 1 ? `${head}, and this is two of them.` : `${head}.`;
  return `${head}, and ${had === "move" ? (one.plain.feet > 0 ? "they have moved" : "getting up from the ground was their move") : had === "action" ? "they have taken an action" : "they have taken a Bonus Action"}.`;
}

/** Whether a line fits the turn of someone held to one of the three. Answers with why not, or nothing. */
export function oneMissing(left: TurnLeft, s: { costs: readonly Cost[]; feet?: number }): string {
  if (!left.one) return "";
  const takes = thingsOf(s);
  return new Set([...left.one.had, ...takes]).size > 1 ? oneWhy(left.one, takes) : "";
}

/** The same for the screen, in a few words. */
export const oneWords = (one: NonNullable<TurnLeft["one"]>): string => (one.two ? `${one.source}: the action or the move, not both, and no Bonus Action` : `${one.source}: only one of the action, the Bonus Action and the move`);
const numbedWhy = (source: string): string => `${source}: they can take no Bonus Action.`;

// ---- an action or a Bonus Action, and one attack ---------------------------------------------
// spells/spell-descriptions/slow: "On its turns, it can take either an action or a Bonus Action, not both, and it can
// make only one attack if it takes the Attack action." (docs/rulebook.md R99)

/**
 * The turn of someone slowed. Once they take an action there is no Bonus Action and no second action, and the attack
 * they made with an Attack action is its only one: none of those the class adds, none a Multiattack holds (a
 * Multiattack is made "as part of the Attack action"), no Nick, Cleave or Horde Breaker after it. Once they take a
 * Bonus Action there is no action. Their move is theirs either way, and a Reaction is taken from them by the spell itself.
 */
function heldSlow(plain: TurnLeft, source: string, each = false): TurnLeft {
  const slow = { source, plain, ...(each ? { each: true as const } : {}) };
  // monsters/copper-dragons, Slowing Breath: "and it can take either an action or a Bonus Action on its turn, not both".
  if (each && plain.acted) return { ...plain, bonus: false, quick: false, slow };
  if (plain.acted) return { ...plain, actions: 0, haste: false, attacks: 0, bonus: false, quick: false, light: "", cleave: null, horde: true, slow };
  if (!plain.bonus) return { ...plain, actions: 0, haste: false, attacks: 0, slow };
  return { ...plain, slow };
}

/** Why the turn of someone slowed does not hold this. `both`: the line asked for takes an action and a Bonus Action at once. */
export function slowWhy(slow: NonNullable<TurnLeft["slow"]>, both = false): string {
  const head = `${slow.source}: on their turn they can take an action or a Bonus Action, not both${slow.each ? "" : ", and make one attack with an Attack action"}`;
  if (both) return `${head}, and this takes both.`;
  return slow.plain.acted ? `${head}, and they have taken their action.` : slow.plain.bonus ? `${head}.` : `${head}, and they have taken their Bonus Action.`;
}

/** Whether a line fits the turn of someone slowed, where it takes an action and a Bonus Action at once. Answers with why not, or nothing. */
export function slowMissing(left: TurnLeft, s: { costs: readonly Cost[] }): string {
  if (!left.slow) return "";
  return s.costs.some((c) => ACTION_COSTS.has(c)) && s.costs.includes("bonus") ? slowWhy(left.slow, true) : "";
}

/** The same for the screen, in a few words. */
export const slowWords = (slow: NonNullable<TurnLeft["slow"]>): string => `${slow.source}: the action or the Bonus Action, not both${slow.each ? "" : ", and one attack"}`;

// ---- a command ---------------------------------------------------------------------------------
// spells/spell-descriptions/command: "The target must succeed on a Wisdom saving throw or follow the command on its
// next turn." (docs/rulebook.md R104)

/**
 * The turn of someone who follows a command: nothing of it is theirs to choose. No action, no Bonus Action and no
 * move of their own; the move a word asks for is made by the app (src/server/rulebook/command.ts), and is counted in
 * `plain`. A Reaction is no part of what a turn holds, and stays. So does the Bonus Action of whoever only has to run.
 */
function heldCommand(plain: TurnLeft, source: string, word: string): TurnLeft {
  return { ...plain, actions: 0, haste: false, attacks: 0, ...(onlyRuns(source) ? {} : { bonus: false, quick: false }), strikes: 0, blow: "", still: true, told: { source, word, plain } };
}

/** Whether a line fits the turn of someone who follows a command: nothing that takes a move, an action or a Bonus Action does. Answers with why not, or nothing. */
export function toldMissing(left: TurnLeft, s: { costs: readonly Cost[]; feet?: number }): string {
  if (!left.told) return "";
  return thingsOf(s).some((t) => t !== "bonus" || !onlyRuns(left.told!.source)) || s.costs.includes("strike") ? commandWhy(left.told.source, left.told.word) : "";
}

// ---- no action and no Bonus Action -------------------------------------------------------------
// spells/spell-descriptions/stinking-cloud: "Each creature that starts its turn in the Sphere must succeed on a
// Constitution saving throw or have the Poisoned condition until the end of the current turn. While Poisoned in this
// way, the creature can't take an action or a Bonus Action." (docs/rulebook.md R114)

/**
 * The turn of someone who can take no action and no Bonus Action: no attack, no spell that takes either, none of the
 * strikes a Bonus Action gave. Their move is theirs, and so is a Reaction, which is no part of what a turn holds.
 */
function heldNone(plain: TurnLeft, source: string): TurnLeft {
  return { ...plain, actions: 0, haste: false, attacks: 0, bonus: false, quick: false, strikes: 0, blow: "", none: { source, plain } };
}

/** Why the turn of someone who can take no action and no Bonus Action does not hold this. */
export const noneWhy = (none: NonNullable<TurnLeft["none"]>): string => `${none.source}: they can take no action and no Bonus Action this turn. Their move is theirs still.`;

/** Whether a line fits such a turn: nothing that takes an action or a Bonus Action does. Answers with why not, or nothing. */
export function noneMissing(left: TurnLeft, s: { costs: readonly Cost[] }): string {
  if (!left.none) return "";
  return s.costs.some((c) => ACTION_COSTS.has(c)) || s.costs.includes("bonus") || s.costs.includes("strike") ? noneWhy(left.none) : "";
}

/** The turn of someone confused, who takes no Bonus Action (src/shared/rulebook-mind.ts). */
const heldLess = (plain: TurnLeft, bars: "bonus" | "action", why: string): TurnLeft =>
  bars === "bonus" ? { ...plain, bonus: false, quick: false, strikes: 0, less: { why, bars, plain } } : { ...plain, actions: 0, haste: false, attacks: 0, less: { why, bars, plain } };
/** Whether a line fits such a turn. Answers with why not, or nothing. */
export function lessMissing(left: TurnLeft, s: { costs: readonly Cost[] }): string {
  if (!left.less) return "";
  return (left.less.bars === "bonus" ? s.costs.includes("bonus") || s.costs.includes("strike") : s.costs.some((c) => ACTION_COSTS.has(c))) ? left.less.why : "";
}

/** The same for the screen, in a few words. */
export const noneWords = (none: NonNullable<TurnLeft["none"]>): string => `${none.source}: no action and no Bonus Action this turn`;

/** The same for the screen, in a few words. */
export const toldWords = (told: NonNullable<TurnLeft["told"]>): string => commandLeft(told.source, told.word);

// ---- either limit ----------------------------------------------------------------------------

/**
 * Where a limit on their turn alone is in the way of something, the limit's reason; nothing where the turn would not
 * hold it without the limit either. `fits`: whether a turn holds what was asked for.
 */
export function limitWhy(left: TurnLeft, fits: (left: TurnLeft) => boolean): string {
  if (left.told && fits(left.told.plain)) return commandWhy(left.told.source, left.told.word);
  if (left.none && fits(left.none.plain)) return noneWhy(left.none);
  if (left.less && fits(left.less.plain)) return left.less.why;
  if (left.one && left.one.had.length > 0 && fits(left.one.plain)) return oneWhy(left.one);
  if (left.slow && (left.slow.plain.acted || !left.slow.plain.bonus) && fits(left.slow.plain)) return slowWhy(left.slow);
  return "";
}

/** Whether a line that the turn holds piece by piece is more than a limit lets one turn have. Answers with why, or nothing. */
export const limitMissing = (left: TurnLeft, s: { costs: readonly Cost[]; feet?: number }): string => toldMissing(left, s) || noneMissing(left, s) || lessMissing(left, s) || oneMissing(left, s) || slowMissing(left, s);

function spend(left: TurnLeft, s: Spends): TurnLeft {
  const now: TurnLeft = { ...left, feet: left.feet + (s.feet ?? 0), dashes: left.dashes + (s.dash ? 1 : 0), still: left.still || s.still === true, step: s.gives?.step === "whole" ? "whole" : s.gives?.step === true || s.gives?.prowl === true, prowls: s.gives?.prowl ? "begins" : left.prowls && s.costs.length === 0 && !s.gives && !s.dash ? "goes" : undefined, justBonus: s.costs.includes("bonus") && !s.dash, hurtBy: [], missedBy: [], late: false };
  if (s.costs.some((c) => ACTION_COSTS.has(c))) now.acted = true;
  // What takes the place of two attacks of a Multiattack is one thing made in it.
  let told = false;
  for (const cost of s.costs) {
    if (cost === "action" || cost === "magic") now.actions -= 1;
    if (cost === "magic") now.magic = true;
    if (cost === "bonus") now.bonus = false;
    if (cost === "reaction") now.reaction = false;
    if (cost === "parting") now.parted = (now.parted ?? 0) + 1;
    if (cost === "strike") now.strikes -= 1;
    if (cost === "given") {
      // "The dragon moves up to half its Speed, and it makes one Rend attack": the move comes before the blow.
      if (now.legend) now.legend = { ...now.legend, spell: undefined, act: undefined, ...(now.blow !== "" || now.legend.act !== undefined ? { part: 0 } : {}) };
      now.blow = "";
    }
    if (cost === "nick") now.nick = true;
    if (cost === "horde") now.horde = true;
    if (cost === "haste") now.haste = false;
    if (cost === "cleave") now.cleaved = true;
    if (cost === "slot") now.slot = true;
    if (cost === "attack") {
      if (now.attacks > 0 && !s.fresh) {
        now.attacks -= 1;
        if (now.multi.length > 0 && !told) now.multi = [...now.multi, s.with ?? ""];
      } else {
        now.shot = [];
        now.multi = s.with ? [s.with] : [];
        now.actions -= 1;
        now.attacks = (s.attacks ?? 1) - 1;
      }
      told = true;
      now.attacked = true;
      if (s.light) now.light = s.light;
    }
  }
  if (s.gives) {
    now.actions += s.gives.action ?? 0;
    now.attacks += s.gives.attacks ?? 0;
    now.strikes += s.gives.strikes ?? 0;
    if (s.gives.quick !== undefined) now.quick = s.gives.quick;
    if (s.gives.half) now.halves += 1;
    now.more += s.gives.feet ?? 0;
    if (s.gives.blow) now.blow = s.gives.blow;
  }
  now.actions = Math.max(0, now.actions);
  return now;
}

/** What everyone in the fight has left, by person. Someone not in it is who has done nothing yet. */
export function turnsLeft(lines: readonly ({ fight?: FightEvent; legend?: LegendDone; spends?: Spends; turned?: Turned; attack?: Partial<AttackRoll>; cast?: Pick<CastRoll, "personId" | "spell" | "dropped"> & { results: readonly { targetId: number }[] }; held?: Pick<Held, "personId" | "spell" | "kept">; book?: { type: string; taken?: number }; gift?: { targetId: number; id: string }; mended?: { personId: number; by?: number; reaction?: true }; use?: { personId: number; saves?: readonly { success: boolean }[] } } | null)[], own?: (personId: number) => readonly string[] | undefined, ready?: (personId: number) => boolean): (personId: number) => TurnLeft {
  // What lasts on somebody, without the conditions their own sheet keeps off them (`own`, src/shared/rulebook-proof.ts).
  const lastingIn = (some: readonly unknown[]): Given[] => (own ? takingHold(lastingOf(some as (LastingLine | null)[]), own) : lastingOf(some as (LastingLine | null)[]));
  const left = new Map<number, TurnLeft>();
  const down = new Set<number>();
  /** Whom each caster keeps Haste on, and whether the casting's own line keeps what it left (it was cast in a fight). */
  const haste = new Map<number, { to: number; given: boolean }>();
  const takers = turnTakers();
  for (const [at, line] of lines.entries()) {
    const a = line?.attack;
    const c = line?.cast;
    if (c?.dropped === "Haste") haste.delete(c.personId);
    if (c?.spell === "Haste" && c.results[0]) {
      const to = c.results[0].targetId;
      haste.set(c.personId, { to, given: ((line as LastingLine | null)?.gives ?? []).some((g) => g.what === "hasted" && g.personId === to) });
      left.set(to, { ...(left.get(to) ?? FRESH), hasted: true, haste: true });
    }
    if (line?.held?.spell === "Haste" && !line.held.kept) {
      const from = haste.get(line.held.personId);
      haste.delete(line.held.personId);
      if (from !== undefined) left.set(from.to, { ...(left.get(from.to) ?? FRESH), hasted: false, haste: false });
    }
    if (a?.mastery?.name === "Topple" && a.mastery.save?.success === false) down.add(a.targetId!);
    if (line?.gift?.id === "hill") down.add(line.gift.targetId);
    for (const g of (line as LastingLine | null)?.gives ?? []) if (g.what === "prone" && !g.spell && !g.save) down.add(g.personId);
    for (const x of (line as LastingLine | null)?.lifts ?? []) if (x.what === "prone") down.delete(x.personId);
    if (line?.spends) left.set(line.spends.personId, spend(left.get(line.spends.personId) ?? FRESH, line.spends));
    // "Failure: ... The kraken then moves up to its Speed": the way off comes once somebody failed (docs/rulebook.md R287).
    const use = line?.use;
    const legendary = use && left.get(use.personId);
    if (legendary?.legend?.flees && use?.saves?.some((s) => !s.success)) left.set(use.personId, { ...legendary, legend: { ...legendary.legend, part: 1 } });
    // A ward turned their attack or spell: it can still go to somebody else, until they attack or cast again. One
    // made for a Reaction was for whoever set it off, and is lost.
    const t = line?.turned;
    if (t && !line?.spends?.costs.includes("reaction")) {
      const was = left.get(t.personId) ?? FRESH;
      // Turned again at the new target, it is still the same one, and goes back to nobody it was turned from.
      const same = was.turned?.kind === t.kind && was.turned.name === t.name && (line?.spends?.costs.length ?? 0) === 0;
      left.set(t.personId, { ...was, turned: { kind: t.kind, name: t.name, from: [...(same ? was.turned!.from : []), t.targetId], ...(t.slot !== undefined ? { slot: t.slot } : {}) } });
    } else {
      const did = a?.personId !== undefined ? { who: a.personId, kind: "attack" } : c ? { who: c.personId, kind: "spell" } : null;
      const was = did ? left.get(did.who) : undefined;
      if (did && was?.turned?.kind === did.kind) {
        const { turned: _turned, ...rest } = was;
        left.set(did.who, rest);
      }
    }
    const to = line?.spends?.to;
    if (to) left.set(to.personId, spend(left.get(to.personId) ?? FRESH, { personId: to.personId, costs: [to.reaction ? "reaction" : to.bonus ? "bonus" : "action"], ...(to.dash ? { dash: true } : {}), ...(to.strikes ? { gives: { strikes: to.strikes } } : {}) }));
    // A Reaction that mended a roll of somebody's goes with the line of that roll (rulebook-mend.ts).
    if (line?.mended?.reaction) {
      const who = line.mended.by ?? line.mended.personId;
      left.set(who, spend(left.get(who) ?? FRESH, { personId: who, costs: ["reaction"] }));
    }
    // A familiar's attack is charged to its Warlock, and is no attack of theirs: what they attacked last, and with what, stays as it was.
    const own = line?.spends !== undefined && (a?.personId ?? line.spends.personId) === line.spends.personId;
    if (own && a?.targetId !== undefined && a.name !== undefined && line?.spends) left.set(line.spends.personId, { ...left.get(line.spends.personId)!, last: { targetId: a.targetId, name: a.name } });
    if (own && a?.name !== undefined && line?.spends?.costs.includes("attack") && loads({ name: a.name })) left.set(line.spends.personId, { ...left.get(line.spends.personId)!, shot: [...left.get(line.spends.personId)!.shot, a.name] });
    if (a?.mastery?.name === "Cleave" && line?.spends) left.set(a.personId!, { ...left.get(a.personId!)!, cleave: { targetId: a.targetId!, name: a.name! } });
    // classes/barbarian: Retaliation answers "damage from a creature that is within 5 feet of you". A blow by hand is struck from there.
    if (a?.how === "melee" && a.personId !== undefined && line?.book?.type === "damage" && (line.book.taken ?? 0) > 0) {
      const hurt = left.get(a.targetId!) ?? FRESH;
      if (hurt.reaction && !hurt.hurtBy.includes(a.personId)) left.set(a.targetId!, { ...hurt, hurtBy: [...hurt.hurtBy, a.personId] });
    }
    // An attack roll that hit a Mirror Image's duplicate did not miss them.
    if (a?.how === "melee" && a.personId !== undefined && a.hit === false && !a.image) {
      const missed = left.get(a.targetId!) ?? FRESH;
      if (missed.reaction && !missed.missedBy.includes(a.personId)) left.set(a.targetId!, { ...missed, missedBy: [...missed.missedBy, a.personId] });
    }
    // A Legendary Action holds what its words say and nothing of a turn. Their Reaction is as it was.
    const legend = line?.legend;
    if (legend) {
      const was = left.get(legend.personId) ?? FRESH;
      const { name, spell, act, part, quiet, flees, lands, blow = "" } = legend;
      left.set(legend.personId, { ...FRESH, reaction: was.reaction, hurtBy: was.hurtBy, missedBy: was.missedBy, late: was.late, kept: was.kept, hasted: was.hasted, actions: 0, bonus: false, blow, legend: { name, spell, act, part, quiet, flees, lands } });
    }
    const f = line?.fight;
    const begins = takers(f);
    if (f?.type === "start" || f?.type === "end") {
      left.clear();
      down.clear();
    }
    // A turn begins: everything is there again, a Reaction among it.
    if (f?.type === "turn" || (f?.type === "leave" && f.next !== "")) {
      // A blow that was not answered before their own turn ended is past answering.
      for (const [who, was] of left) if (was.late) left.set(who, { ...was, hurtBy: [], missedBy: [], late: false });
      // "On a turn, you can expend only one spell slot to cast a spell": a turn is anybody's, so a spell slot spent on
      // their own turn leaves them free to spend one on a Reaction in the next one's.
      for (const [who, was] of left) if (was.slot) left.set(who, { ...was, slot: false });
      for (const [who, was] of left) if (was.legend) left.set(who, { ...was, blow: "", legend: undefined });
      // "The marilith can take one Reaction on every turn of combat": a turn is anybody's.
      for (const [who, was] of left) if (!was.reaction && ready?.(who)) left.set(who, { ...was, reaction: true });
      for (const who of begins) {
        const hurtBy = left.get(who)?.hurtBy ?? [];
        const missedBy = left.get(who)?.missedBy ?? [];
        // Someone held stays where they are, on the ground: "If your Speed is 0, you can't right yourself."
        const rises = down.has(who) && !pinned(lastingIn(lines.slice(0, at + 1)), who) && down.delete(who);
        left.set(who, { ...FRESH, kept: (left.get(who) ?? FRESH).reaction, gotUp: rises, ...((feet) => (rises && feet !== undefined ? { rose: feet } : {}))(f?.type === "turn" ? f.rises?.find((x) => x.personId === who)?.feet : undefined), ...([...haste.values()].some((h) => h.to === who) ? { hasted: true, haste: true } : {}), hurtBy, missedBy, late: hurtBy.length + missedBy.length > 0 });
      }
    }
  }
  // What limits a turn is read from what lasts on them now: held to one of the three (Abjure Foes), slowed (Slow),
  // a Haste that has run out with its minute, which the lines above do not see, a command they follow this turn, and
  // a turn that holds no action and no Bonus Action (Stinking Cloud).
  const limits: ReadonlySet<string> = new Set(["one-thing", "numbed", "slowed", "either", "hasted", "commanded", "no-action", "confused", "cowed", "formed"]);
  const lasting = lines.some((l) => ((l as LastingLine | null)?.gives ?? []).some((g) => limits.has(g.what))) ? lastingIn(lines).filter((g) => limits.has(g.what)) : [];
  const on = (personId: number, what: string): Given | undefined => lasting.find((g) => g.what === what && g.personId === personId);
  return (personId) => {
    let now = left.get(personId) ?? FRESH;
    const fast = now.hasted ? [...haste.values()].filter((h) => h.to === personId) : [];
    if (fast.length > 0 && fast.every((h) => h.given) && !on(personId, "hasted")) now = { ...now, hasted: false, haste: false };
    // What limits "its turns" is no part of what comes after somebody else's.
    if (now.legend) return now;
    // Which of the three the turn has had is read before Slow takes anything out of it.
    const had = thingsHad(now);
    const slowed = on(personId, "slowed");
    if (slowed) now = heldSlow(now, slowed.source);
    const either = on(personId, "either");
    if (either && !slowed) now = heldSlow(now, either.source, true);
    const one = on(personId, "one-thing");
    if (one) now = heldToOne(now, one.source, had);
    // An Ice Devil's spear: the move or the action, and the third is not there at all.
    const numbed = one ? undefined : on(personId, "numbed");
    if (numbed) now = heldLess(heldToOne(now, numbed.source, had, true), "bonus", numbedWhy(numbed.source));
    // A command is on them for the one turn it is for: until then it waits, and limits nothing.
    const none = on(personId, "no-action");
    if (none) now = heldNone(now, none.source);
    const confused = on(personId, "confused");
    if (confused) now = heldLess(now, "bonus", confusedWhy(confused.source));
    const cowed = on(personId, "cowed");
    if (cowed) now = heldLess(now, "action", cowedWhy(cowed.source));
    // A Vampire that is mist. What brings it back is a Bonus Action.
    const mist = on(personId, "formed");
    if (mist?.word === "mist") now = heldLess(now, "action", mistWhy);
    const told = lasting.find((g) => g.what === "commanded" && g.personId === personId && g.until === "turn");
    return told ? heldCommand(now, told.source, told.word ?? "") : now;
  };
}

// ---- an attack -----------------------------------------------------------------------------

/** Whether this is the attack or the spell a ward just turned, now for nobody it was turned from. */
export const reaimed = (left: TurnLeft, kind: Turned["kind"], name: string, at: readonly number[]): boolean =>
  left.turned?.kind === kind && left.turned.name === name && !at.some((id) => left.turned!.from.includes(id));

/** How many attacks one Attack action holds for them with this attack: their class's, or a Warlock's Thirsting Blade. */
export function attacksWith(sheet: Sheet, attack: Pick<Attack, "name">): number {
  const own = Math.max(attacksOf(sheet.character), ownAttacks(classStateOf(sheet)));
  const has = picksOf(sheet);
  // Only the pact weapon has them: the one chosen in the steps, or any Melee weapon for a sheet that names none.
  if (attack.name === UNARMED || !has.includes("thirsting-blade") || !pactWeaponIs(sheet, attack)) return own;
  return Math.max(own, has.includes("devouring-blade") ? 3 : 2);
}

const picksOf = (sheet: Sheet): string[] => Object.values(classStateOf(sheet)?.picks ?? {}).flatMap((v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []));

/**
 * What one more attack would cost someone, or why the turn does not hold it.
 * `mine`: it is their turn. At any other time an attack needs an opening (`openingCost`).
 */
export function attackCost(left: TurnLeft, mine: boolean, sheet: Sheet, attack: Pick<Attack, "name" | "rider">, targetId?: number): Omit<Spends, "personId"> | { problem: string } {
  if (!mine) return { problem: "It is not their turn. Until it is, they strike only at someone who leaves their reach, for their Reaction." };
  // spells/spell-descriptions/sanctuary: "either choose a new target or lose the attack or spell". The attack a ward
  // turned is the same attack at somebody else, and was paid for when it was turned.
  if (reaimed(left, "attack", attack.name, targetId === undefined ? [] : [targetId])) return { costs: [] };
  if (left.legend) return left.blow === attack.name ? { costs: ["given"] } : { problem: legendWhy(left.legend) };
  const monk = classLevel(sheet.character, "monk") > 0;
  const bare = attack.name === UNARMED;
  const light = weaponOf(attack)?.light === true;
  const own = ownBonusStrike(classStateOf(sheet), attack.name);
  if ((bare || own) && left.strikes > 0) return { costs: ["strike"] };
  // "and it makes one Rend attack": it is there at once, before what the turn held already.
  if (left.blow === attack.name) return { costs: ["given"] };
  if (own) {
    if (own.second && left.last?.name !== own.second) return { problem: `${own.name} comes right after an attack with ${own.second}, in the same turn.` };
    return left.bonus ? { costs: ["bonus"] } : { problem: "Their Bonus Action is used this turn." };
  }
  const ways = readMultiattack(sheet.multiattack, sheet.attacks ?? [], usesOf(sheet));
  if (left.attacks > 0 && left.multi.length > 0) {
    if (holds(ways, [...left.multi, attack.name])) return { costs: ["attack"], with: attack.name };
    return { problem: `Their Multiattack has no ${attack.name} left in it: ${sheet.multiattack}` };
  }
  if (left.attacks > 0 && spent(left, sheet, attack)) {
    if (left.actions > 0) return { costs: ["attack"], attacks: attacksWith(sheet, attack), fresh: true, ...(light ? { light: attack.name } : {}) };
    return { problem: loadingWhy(attack.name) };
  }
  if (left.attacks > 0) return { costs: ["attack"], ...(light ? { light: attack.name } : {}) };
  if (left.actions > 0 && holds(ways, [attack.name])) return { costs: ["attack"], attacks: mostWith(ways, attack.name), with: attack.name };
  if (left.actions > 0) return { costs: ["attack"], attacks: attacksWith(sheet, attack), ...(light ? { light: attack.name } : {}) };
  // equipment/weapons/properties/light: "That extra attack must be made with a different Light weapon", and the mastery property Nick: the extra attack is part of the Attack action.
  const second = light && left.light !== "" && left.light !== attack.name && !left.nick;
  if (second && masteryOf(sheet, attack) === "Nick") return { costs: ["nick"] };
  if (second && left.bonus) return { costs: ["bonus", "nick"] };
  // classes/monk/monk-class-features/level-1-martial-arts: "You can make an Unarmed Strike as a Bonus Action", one of
  // the benefits they have "while you are unarmed or wielding only Monk weapons and you aren't wearing armor or
  // wielding a Shield" (src/shared/rulebook-armor.ts).
  const ended = bare && monk && left.bonus ? martialArtsEnded(sheet) : "";
  if (bare && monk && left.bonus && !ended) return { costs: ["bonus"] };
  if (left.last && !left.horde && !spent(left, sheet, attack) && left.last.name === attack.name && left.last.targetId !== targetId && picksOf(sheet).includes("horde-breaker")) return { costs: ["horde"] };
  if (left.haste) return { costs: ["haste"] };
  // equipment/weapons/mastery-properties/cleave: "against a second creature within 5 feet of the first".
  if (left.cleave && !left.cleaved && left.cleave.name === attack.name && left.cleave.targetId !== targetId) return { costs: ["cleave"] };
  if (left.multi.length > 0) return { problem: "Their Multiattack is all made this turn. End the turn." };
  if (ended) return { problem: `They wear ${ended}, and Martial Arts gives no Unarmed Strike as a Bonus Action in armor or with a Shield.` };
  const each = attacksWith(sheet, attack);
  return { problem: left.attacked ? `Their Attack action holds ${each === 1 ? "one attack" : `${each} attacks`}, and the turn has had ${each === 1 ? "it" : "them"}. End the turn.` : "Their action is used this turn, so there is no attack left in it. End the turn." };
}

/**
 * What a stat block's action that is no attack costs (src/shared/rulebook-acts.ts; docs/rulebook.md R225), or why it
 * cannot be used now. Where the Multiattack "uses" it, it is one of what that holds; else it is an action of its own.
 */
export function actCost(left: TurnLeft, mine: boolean, sheet: Sheet, name: string): Omit<Spends, "personId"> | { problem: string } {
  if (!mine) return { problem: "It is not their turn yet." };
  if (left.legend) return left.legend.act === name ? { costs: ["given"] } : { problem: legendWhy(left.legend) };
  const acts = usesOf(sheet);
  // Printed among its Bonus Actions, it is no part of a Multiattack (docs/rulebook.md R227).
  if (acts.find((a) => a.name === name)?.bonus) return left.bonus ? { costs: ["bonus"] } : { problem: "Their Bonus Action is used this turn." };
  const ways = readMultiattack(sheet.multiattack, sheet.attacks ?? [], acts);
  const fits = ways.filter((c) => holds([c], left.attacks > 0 ? [...left.multi, name] : [name]));
  const takes = (c: Combination | undefined): Cost[] => Array.from({ length: c?.for.includes(name) ? (c.per ?? 1) : 1 }, () => "attack" as const);
  if (left.attacks > 0 && left.multi.length > 0) {
    if (fits.length > 0) return { costs: takes(fits[0]), with: name };
    // An action more than the one the Multiattack is made with is theirs to use as they like.
    if (left.actions <= 0) return { problem: `Their Multiattack has no ${name} left in it: ${sheet.multiattack}` };
  }
  if (left.actions <= 0) return { problem: "Their action is used this turn." };
  if (!(left.attacks > 0) && fits.length > 0) return { costs: takes(fits[0]), attacks: mostWith(ways, name), with: name };
  return { costs: ["action"] };
}

/**
 * What an attack costs a companion who acts in somebody else's turn: one of the strikes it was told to make, and with
 * none left there is nothing it does by itself but guard.
 */
const ledCost = (left: TurnLeft, holder: string): Omit<Spends, "personId"> | { problem: string } =>
  left.strikes > 0 ? { costs: ["strike"] } : { problem: `It strikes only when ${holder} tells it to, and nothing is left this turn to tell it with.` };

/** Whether a Loading weapon has had its one shot of this action, for whoever that holds. */
export const spent = (left: Pick<TurnLeft, "shot">, sheet: Sheet, attack: Pick<Attack, "name">): boolean => left.shot.includes(attack.name) && !(isCrossbow(attack) && ownBolts(classStateOf(sheet), "loads") !== "");

/** Why a Loading weapon shoots no more in the same action. */
export const loadingWhy = (name: string): string => `${name} has to be loaded again, and shoots once in an action. Attack with something else, or end the turn.`;

/** Why an attack adds no ability modifier to its damage: it is the second of two Light weapons, or the one Cleave gives. Empty when it does. */
export const barelyWhy = (s: Omit<Spends, "personId">, bothHands: boolean): string =>
  s.costs.includes("cleave") ? "Cleave: this attack adds no ability modifier to its damage." : s.costs.includes("nick") && !bothHands ? "The second of two Light weapons adds no ability modifier to its damage." : "";

// ---- everything else -------------------------------------------------------------------------

/** Whether the turn still holds this. Answers with why not, or nothing. */
export function missing(left: TurnLeft, mine: boolean, costs: readonly Cost[]): string {
  if (!mine && costs.some((c) => c !== "reaction" && c !== "slot")) return "It is not their turn yet.";
  if (costs.includes("reaction") && !left.reaction) return "Their Reaction is used until their next turn begins.";
  if (costs.includes("bonus") && !left.bonus) return "Their Bonus Action is used this turn.";
  if (costs.includes("strike") && left.strikes <= 0) return "No Unarmed Strike they were given this turn is left.";
  if (costs.includes("attack") && left.attacks <= 0 && left.actions <= 0) return "There is no attack left in their turn to give up for it.";
  if ((costs.includes("action") || costs.includes("magic")) && left.actions <= 0) return "Their action is used this turn.";
  if (costs.includes("magic") && left.magic) return "Their action went on magic this turn, and a second one cannot.";
  // playing-the-game/spells: "On a turn, you can expend only one spell slot to cast a spell."
  if (costs.includes("slot") && left.slot) return "They have spent a spell slot this turn, and one is the most a turn holds. A cantrip costs none.";
  return "";
}

/**
 * What of a turn could each pay for a Dash or a Disengage action, in the order it is taken (docs/rulebook.md R203). Each
 * of the two takes one of them for itself. `quick`: a Rogue's Cunning Action, a Monk's own or a spy's, which take either
 * as a Bonus Action. Haste's action is for both of them too, and is kept for last.
 */
export const hurriesOf = (left: Pick<TurnLeft, "actions" | "bonus" | "haste">, quick: boolean): Cost[] => [...(quick && left.bonus ? (["bonus"] as const) : []), ...Array.from({ length: Math.max(0, left.actions) }, () => "action" as const), ...(left.haste ? (["haste"] as const) : [])];

/**
 * What running and slipping away take of a turn together, one thing each. Null when it does not hold them. `ways`: from
 * `hurriesOf`. `sprint`: Expeditious Retreat, whose Bonus Action is for the run alone. `slinks`: a goblin's Nimble Escape,
 * whose Bonus Action is for slipping away alone (docs/rulebook.md R227).
 */
export function hurryCosts(ways: readonly Cost[], how: { dash?: boolean; slips?: boolean }, sprint: boolean, slinks = false): Cost[] | null {
  const from = [...ways];
  const costs: Cost[] = [...(how.slips ? (slinks ? (["bonus"] as const) : from.splice(0, 1)) : []), ...(how.dash ? (sprint && !(how.slips && slinks) ? (["bonus"] as const) : from.splice(0, 1)) : [])];
  return costs.length < (how.slips ? 1 : 0) + (how.dash ? 1 : 0) ? null : costs;
}

/** Why a turn does not hold what was told in one breath, when each of them alone it would: each takes an action. */
export function hurryWhy(told: readonly string[]): string {
  const all = told.length < 2 ? (told[0] ?? "") : `${told.slice(0, -1).join(", ")} and ${told.at(-1)}`;
  return `${all.charAt(0).toUpperCase()}${all.slice(1)} take an action each, and the turn does not hold that many.`;
}

/** A casting time of a minute or longer, which no turn holds. */
export const isLong = (castingTime: string): boolean => /\b(?:minutes?|hours?)\b/i.test(castingTime.split(",")[0]!);

/** What a spell costs whoever casts it. */
export function spellCost(left: TurnLeft, castingTime: string, slot: boolean): Cost[] {
  const base: Cost = /^bonus action/i.test(castingTime) || (left.quick && /^action/i.test(castingTime)) ? "bonus" : /^reaction/i.test(castingTime) ? "reaction" : "magic";
  return slot ? [base, "slot"] : [base];
}

/** A cantrip in place of one attack of the Attack action, for whoever can, once in each: or nothing, and it costs what a spell does. */
export function cantripCost(left: TurnLeft, sheet: Sheet, castingTime: string, had: boolean): Omit<Spends, "personId"> | null {
  if (had || !/^action/i.test(castingTime) || !ownCantrip(classStateOf(sheet)) || (left.attacks === 0 && left.actions === 0)) return null;
  return { costs: ["attack"], ...(left.attacks > 0 ? {} : { attacks: attacksWith(sheet, { name: "" }) }) };
}

/** A spell in place of several attacks of the Attack action, for whoever can: or nothing, and it costs what a spell does. */
export function warcastCost(left: TurnLeft, sheet: Sheet, castingTime: string, level: number, slot: boolean): Omit<Spends, "personId"> | null {
  const war = ownWarcast(classStateOf(sheet));
  if (!war || level < 1 || level > war.most || !/^action/i.test(castingTime) || (slot && left.slot)) return null;
  const each = attacksWith(sheet, { name: "" });
  const has = left.attacks > 0 ? left.attacks : left.actions > 0 ? each : 0;
  if (has < war.attacks) return null;
  return { costs: [...Array.from({ length: war.attacks }, () => "attack" as const), ...(slot ? (["slot"] as const) : [])], ...(left.attacks > 0 ? {} : { attacks: each }) };
}

/** What rolling a spell again on a later turn costs, from the spell's own words. Nothing when they name no action. */
export const againCost = (text: string): Cost[] => (/\bBonus Action\b/.test(text) ? ["bonus"] : /\bMagic action\b/.test(text) ? ["magic"] : []);

/** What a use of a class feature does to the turn besides what it costs. */
export function useGives(action: string, level: number, what: string, steady = false): Pick<Spends, "gives" | "dash" | "still"> {
  if (action === "action-surge") return { gives: { action: 1 } };
  if (action === "flurry-of-blows") return { gives: { strikes: level >= 10 ? 3 : 2 } };
  // classes/fighter/fighter-class-features/level-5-tactical-shift
  if (action === "second-wind" && level >= 5) return { gives: { half: true } };
  // classes/barbarian/barbarian-class-features/level-7-instinctive-pounce: "As part of the Bonus Action you take to
  // enter your Rage, you can move up to half your Speed."
  if (action === "rage" && level >= 7) return { gives: { half: true } };
  if (action === "step-of-the-wind" || action === "adrenaline-rush" || what === "Dash") return { dash: true };
  if (action === "steady-aim") return steady ? {} : { still: true };
  if (what === "Quickened Spell") return { gives: { quick: true } };
  return {};
}

/** What an Opportunity Attack costs, or why there is none. One that only such an attack can be made with goes first. */
const openingCost = (left: TurnLeft): Omit<Spends, "personId"> | { problem: string } => ((left.extra ?? 0) > 0 ? { costs: ["parting"] } : reactionCost(left));
const reactionCost = (left: TurnLeft): Omit<Spends, "personId"> | { problem: string } => (left.reaction ? { costs: ["reaction"] } : { problem: "Their Reaction is used until their next turn begins." });

/** Whom someone may strike back at with Retaliation, and what it costs: nothing of a turn that began after the blow. */
export function strikeBack(left: TurnLeft, targetId: number): Omit<Spends, "personId"> | { problem: string } {
  if (!left.hurtBy.includes(targetId)) return { problem: "Retaliation answers a blow at once, and there is none of theirs to answer." };
  return { costs: left.late ? [] : ["reaction"] };
}

/** The same against somebody whose melee attack just missed: a riposte. */
function strikeAtMiss(left: TurnLeft, targetId: number): Omit<Spends, "personId"> | { problem: string } {
  if (!left.missedBy.includes(targetId)) return { problem: "That answers a melee attack that missed them, and there is none of theirs to answer." };
  return { costs: left.late ? [] : ["reaction"] };
}

/** Whose attack was the last thing that happened, whoever it was made at and however it came out. It can still be answered as the next turn begins. */
export function lastStriker(lines: readonly ({ fight?: { type: string; turn?: number }; attack?: { personId?: number }; cast?: unknown; use?: unknown } | null)[]): { by: number; turn?: number } | null {
  let last: { by: number; turn?: number } | null = null;
  for (const l of lines) {
    if (l?.attack?.personId !== undefined) last = { by: l.attack.personId };
    else if (l?.cast || l?.fight?.type === "start" || l?.fight?.type === "end") last = null;
    else if (l?.fight?.type === "turn") last = last !== null && last.turn === undefined && l.fight.turn !== undefined ? { by: last.by, turn: l.fight.turn } : null;
  }
  return last;
}

/** What answering an attack costs, whomever it was made at. */
export function strikeAtBlow(left: TurnLeft, last: { by: number; turn?: number } | null, me: number, targetId: number, free: boolean): Omit<Spends, "personId"> | { problem: string } {
  if (last?.by !== targetId) return { problem: "That answers an attack at once, and theirs was not the last." };
  if (free) return { costs: [] };
  if (last.turn === me && left.kept) return { costs: [] };
  return left.reaction && last.turn !== me ? { costs: ["reaction"] } : { problem: "Their Reaction is used until their next turn begins." };
}

/** One way to strike that is no attack of their own turn, and what it needs to know. */
export interface Strike {
  left: TurnLeft;
  me: number;
  targetId: number;
  /** Whose attack was the last thing that happened (`lastStriker`). */
  last?: ReturnType<typeof lastStriker>;
  /** Whatever it goes with has taken the Reaction already. */
  free?: boolean;
  /** Whose turn a companion acts in. */
  holder?: string;
}

/**
 * Every way to strike outside one's own attacks, and what each one waits for and takes. Another one is another row.
 * - `opening`: at whoever leaves their reach, or at whoever a word sent running: an Opportunity Attack
 * - `back`: at whoever has just hurt them: Retaliation
 * - `miss`: at whoever has just missed them
 * - `blow`: at whoever has just attacked, whomever it was made at
 * - `led`: a companion's, at a word from whoever it serves
 * - `readied`: what the Ready action waited for has happened (src/shared/rulebook-ready.ts)
 */
export const STRIKES: Readonly<Record<"opening" | "back" | "miss" | "blow" | "led" | "readied", (s: Strike) => Omit<Spends, "personId"> | { problem: string }>> = {
  opening: ({ left }) => openingCost(left),
  back: ({ left, targetId }) => strikeBack(left, targetId),
  miss: ({ left, targetId }) => strikeAtMiss(left, targetId),
  blow: ({ left, last, me, targetId, free }) => strikeAtBlow(left, last ?? null, me, targetId, free === true),
  led: ({ left, holder }) => ledCost(left, holder ?? ""),
  readied: ({ left }) => reactionCost(left),
};

/** classes/fighter/fighter-subclass-champion/level-3-remarkable-athlete: "immediately after you score a Critical Hit". On one's own turn. */
export const critStep = (spends: Spends | undefined, crit: boolean, features: readonly string[] | undefined): boolean =>
  !!spends && crit && !spends.costs.includes("reaction") && features?.includes("remarkable-athlete") === true;

/** The feet that step holds, which cost nothing of the turn's own moving. */
export const stepFeet = (left: TurnLeft, speed: number): number => (left.step && !left.still ? Math.floor((left.hasted ? speed * 2 : speed) / (left.prowls || left.step === "whole" ? 1 : 2)) : 0);

/** How many feet someone can still move this turn. */
export function feetLeft(left: TurnLeft, speed: number): number {
  if (left.still) return 0;
  const now = left.hasted ? speed * 2 : speed;
  if (left.legend) return Math.max(0, Math.floor(now * (left.legend.part ?? 0)) - left.feet);
  return stepFeet(left, speed) + Math.max(0, now * (1 + left.dashes) + Math.floor(now / 2) * left.halves + left.more - (left.gotUp ? (left.rose === undefined ? Math.floor(now / 2) : left.rose * (left.hasted ? 2 : 1)) : 0) - left.feet);
}
