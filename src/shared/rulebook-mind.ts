// The spells that rule a mind, and two that work on a body the same way: Suggestion, Mass Suggestion, the three
// Dominates, Compulsion, Confusion, Eyebite, Calm Emotions, Bestow Curse and Enlarge/Reduce (docs/rulebook.md R162 to
// R166). Each has its own handling: what it leaves is here, and what the app does with it as turns come and go is in
// src/server/rulebook/mind.ts.
//
// Nothing here rolls a die or reads a story.

import type { Given, GivenId } from "./rulebook-lasting.ts";
import { SPHERE } from "./rulebook-wards.ts";
import { CARRIED } from "./rulebook-zone.ts";
import { tiedElsewhere } from "./rulebook-clings.ts";
import type { Leaves } from "./rulebook-leaves.ts";

const minute = (what: GivenId, more: Partial<Leaves> = {}): Leaves => ({ what, until: "minute", ...more });
const long = (what: GivenId, minutes: number, more: Partial<Leaves> = {}): Leaves => ({ what, until: "fight", minutes, ...more });

/** How long a casting lasts with the spell slot it was made with, where that hangs on the slot. `free`: nobody concentrates on it. */
export interface Lasts {
  minutes: number;
  free?: true;
}
const HOUR = 60;
const DAY = 24 * HOUR;
/** "If you use a level 9 spell slot, the spell lasts until dispelled." Longer than any story: a hundred years. */
const EVER = 100 * 365 * DAY;

/** What a casting leaves, lasting as its spell slot has it. */
export const lasting = (leaves: readonly Leaves[], lasts: Lasts | undefined): readonly Leaves[] => (lasts ? leaves.map((l) => ({ ...l, until: "fight" as const, minutes: lasts.minutes })) : leaves);

// ---- Suggestion and Mass Suggestion -----------------------------------------------------------
// "The suggestion must sound achievable and not involve anything that would obviously deal damage to the target or its
// allies." What matters to a fight is one of two: they go, or they stay out of it. Anything else is told in the story.

export const SUGGESTION = "Suggestion";
export const MASS_SUGGESTION = "Mass Suggestion";
export const SUGGESTS = ["Leave the fight", "Stand aside"] as const;
export const swayLeaves =
  (minutes: number) =>
  (choice = ""): readonly Leaves[] => [long("charmed", minutes, { allies: true }), long("swayed", minutes, { allies: true, with: "charmed", ...(choice ? { word: choice } : {}) })];
/** Mass Suggestion: "The duration is longer with a spell slot of level 7 (10 days), 8 (30 days), or 9 (366 days)." */
export const massLasts = (slot: number): Lasts | undefined => (slot >= 9 ? { minutes: 366 * DAY } : slot === 8 ? { minutes: 30 * DAY } : slot === 7 ? { minutes: 10 * DAY } : undefined);
export const SUGGESTION_KEEPS =
  "On a failed saving throw: the target is Charmed, and follows the suggestion chosen with the casting. Leave the fight: in their turns they run from the caster, and are out of the fight once they are away. Stand aside: they do nothing in their turns. " +
  "It ends when the caster or someone on their side damages them, and the app has nobody on that side strike at them by itself. Any other suggestion is told in the story.";

// ---- Dominate Beast, Dominate Person, Dominate Monster ----------------------------------------
// "On your turn, you can use this link to issue commands to the target (no action required)". "The target does its best
// to obey on its turn."

export const DOMINATES = ["Dominate Beast", "Dominate Person", "Dominate Monster"] as const;
export const RULE_ORDERS = ["fight", "stay", "leave"] as const;
export type RuleOrder = (typeof RULE_ORDERS)[number];
export const ruleOrder = (word: unknown): RuleOrder | undefined => RULE_ORDERS.find((o) => o === word);
export const ruleLeaves: readonly Leaves[] = [minute("charmed", { tries: "hurt" }), minute("ruled", { with: "charmed", word: "fight" })];
/** Dominate Monster lasts "up to 1 hour" as it is. */
export const monsterLeaves: readonly Leaves[] = lasting(ruleLeaves, { minutes: HOUR });
const longer = (over: number): Lasts | undefined => (over >= 3 ? { minutes: 8 * HOUR } : over === 2 ? { minutes: HOUR } : over === 1 ? { minutes: 10 } : undefined);
/** Dominate Beast: "level 5 (up to 10 minutes), 6 (up to 1 hour), or 7+ (up to 8 hours)"; Dominate Person a level later. */
export const beastLasts = (slot: number): Lasts | undefined => longer(slot - 4);
export const personLasts = (slot: number): Lasts | undefined => longer(slot - 5);
/** "Your Concentration can last longer with a level 9 spell slot (up to 8 hours)." */
export const monsterLasts = (slot: number): Lasts | undefined => (slot >= 9 ? { minutes: 8 * HOUR } : undefined);
export const DOMINATE_KEEPS =
  "On a failed saving throw: the target is Charmed and does as the caster says. In a fight the app has them fight on the caster's side in their own turns; in the caster's turn you can tell them whom to go for, to stand still or to go away, for nothing of the turn. " +
  "Whenever they take damage the app has them make the saving throw again, and a success ends it.";

/** The words of an order given to somebody who is ruled. */
export function orderSays(caster: string, who: string, word: RuleOrder, at = ""): string {
  if (word === "stay") return `${caster} tells ${who}, mind to mind, to stand still.`;
  if (word === "leave") return `${caster} tells ${who}, mind to mind, to go away.`;
  return `${caster} tells ${who}, mind to mind, to ${at ? `go for ${at}` : "fight on their side"}.`;
}

// ---- Compulsion -------------------------------------------------------------------------------
// "you can take a Bonus Action to designate a direction that is horizontal to you. Each Charmed target must use as much
// of its movement as possible to move in that direction on its next turn". "After moving in this way, a target repeats
// the save, ending the spell on itself on a success."

export const COMPULSION = "Compulsion";
export const compelLeaves: readonly Leaves[] = [minute("charmed", { tries: "move" })];
export const DRIVES = ["away", "toward"] as const;
export type Drive = (typeof DRIVES)[number];
export const driveWord = (word: unknown): Drive | undefined => DRIVES.find((d) => d === word);
export const COMPULSION_KEEPS =
  "On a failed saving throw: the target is Charmed until Compulsion ends. In a later turn, or this one, the caster takes a Bonus Action to say which way they go, away from the caster or toward them. As their next turn begins the app moves each of them that way as far as their movement goes, and rolls the saving throw that ends it.";
export const driveSays = (caster: string, names: readonly string[], way: Drive): string => `${caster} points ${names.join(", ")} ${way === "away" ? "away from them" : "toward them"}: they go that way as their next turn begins.`;

// ---- Confusion --------------------------------------------------------------------------------

export const CONFUSION = "Confusion";
export const confusedLeaves: readonly Leaves[] = [minute("confused", { again: true }), minute("no-reaction", { again: true, with: "confused" })];
/** "Roll 1d4 for the direction: 1, north; 2, east; 3, south; or 4, west." */
export const WINDS = ["north", "east", "south", "west"] as const;
/** What a d10 has them do: "consulting the table below." */
export const muddle = (d: number): "Wander" | "Halt" | "Lash" | "" => (d <= 1 ? "Wander" : d <= 6 ? "Halt" : d <= 8 ? "Lash" : "");
export function muddleSays(who: string, source: string, d: number, wind: number): string {
  const head = `${source}: ${who} throws a ${d} on 1d10.`;
  const does = muddle(d);
  if (does === "Wander") return `${head} They take no action, and use all their movement to wander ${WINDS[wind - 1] ?? "off"}.`;
  if (does === "Halt") return `${head} They do not move, and take no action.`;
  if (does === "Lash") return `${head} They do not move, and strike at somebody within their reach, whoever it is.`;
  return `${head} They choose for themselves this turn.`;
}

// ---- Eyebite ----------------------------------------------------------------------------------

export const EYEBITE = "Eyebite";
export const EYES = ["Asleep", "Panicked", "Sickened"] as const;
export function eyeLeaves(choice = ""): readonly Leaves[] {
  if (choice === "Asleep") return [minute("unconscious", { hurt: true })];
  if (choice === "Panicked") return [minute("frightened"), minute("panicked", { with: "frightened" })];
  if (choice === "Sickened") return [minute("poisoned")];
  return [];
}
/** "If the target moves to a space at least 60 feet away from you where it can't see you, this effect ends." */
export const EYE_FEET = 60;
export const EYEBITE_KEEPS =
  "On a failed saving throw the target is one of three, as chosen with the casting. Asleep: Unconscious, until they take damage or somebody takes an action to shake them awake. Panicked: Frightened, and in each of their turns they Dash away from the caster. Sickened: Poisoned. " +
  "While Eyebite is held, its caster can take a Magic action in a later turn to look at somebody else, but at nobody whose saving throw against it succeeded.";
export const eyeAgain = (who: string): string => `${who} has withstood this casting of ${EYEBITE}, and it cannot be turned on them again.`;

// ---- Fear ----------------------------------------------------------------------------------------

export const FEAR = "Fear";
export const hidSays = (who: string, from: string, source: string): string => `${who}'s turn ends with ${from} out of their sight: ${source} has them no longer.`;

export const FEAR_KEEPS =
  "Whoever fails the saving throw drops the weapon they fight with and any light in their hand, and is Frightened. They run from the caster in each of their turns, with the Dash action, while there is anywhere to run to. " +
  "Each time a turn of theirs ends out of sight of the caster, they make the saving throw again, and a success ends the spell on them.";

/** The spells whose sleep somebody else ends: "if another creature takes an action to shake it awake" (Eyebite), and Sleep's own words for the same. */
export const SHAKEN: readonly string[] = ["Sleep", EYEBITE];
/** Whoever sleeps by one of them, or by a stat block's own doing that says the same. */
export const sleepOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.personId === personId && (SHAKEN.includes(g.source) || g.shakes === true) && (g.what === "unconscious" || g.what === "incapacitated"));
export const shakeSays = (who: string, sleeper: string): string => `${who} shakes ${sleeper} awake.`;

// ---- Calm Emotions ----------------------------------------------------------------------------

export const CALM = "Calm Emotions";
export const CALMS = ["Calm", "Indifferent"] as const;
export function calmLeaves(choice = ""): readonly Leaves[] {
  if (choice === "Calm") return [minute("calmed")];
  if (choice === "Indifferent") return [minute("indifferent", { hurt: true })];
  return [];
}
export const CALM_KEEPS =
  "Each Humanoid it is cast on who fails the saving throw is one of two, as chosen with the casting. Calm: they cannot be Charmed or Frightened, and what is on them already does nothing meanwhile. Indifferent: in a fight the app has them leave the caster's side alone, until they take damage or see somebody on their own side take some. " +
  "Somebody on the caster's own side who is to be calm makes no saving throw.";

// ---- Bestow Curse -----------------------------------------------------------------------------

export const CURSE = "Bestow Curse";
const ABILITIES: readonly (readonly [string, string])[] = [["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]];
export const CURSE_ATTACKS = "Worse attacks on the caster";
export const CURSE_TURNS = "Lost turns";
export const CURSE_WOUNDS = "Deeper wounds";
export const CURSES: readonly string[] = [...ABILITIES.map(([, name]) => name), CURSE_ATTACKS, CURSE_TURNS, CURSE_WOUNDS];
export function curseLeaves(choice = ""): readonly Leaves[] {
  const ability = ABILITIES.find(([, name]) => name === choice)?.[0];
  if (ability) return [minute("jinxed", { ability }), minute("dulled", { ability })];
  if (choice === CURSE_ATTACKS) return [minute("awed")];
  if (choice === CURSE_TURNS) return [minute("dithers", { tries: "start" })];
  if (choice === CURSE_WOUNDS) return [minute("withered")];
  return [];
}
/** "a level 4 spell slot, you can maintain Concentration on it for up to 10 minutes. If you use a level 5+ spell slot, the spell doesn't require Concentration". */
export const curseLasts = (slot: number): Lasts | undefined =>
  slot >= 9 ? { minutes: EVER, free: true } : slot >= 7 ? { minutes: DAY, free: true } : slot >= 5 ? { minutes: 8 * HOUR, free: true } : slot === 4 ? { minutes: 10 } : undefined;
/** "the target takes an extra 1d8 Necrotic damage." */
export const WITHERS = { count: 1, sides: 8, plus: 0, kind: "Necrotic" } as const;
export const witherOf = (on: readonly Given[], by: number, target: number): Given | undefined => on.find((g) => g.what === "withered" && g.personId === target && g.by === by);
export const witherWhy = (source: string): string => `${source}: 1d8 Necrotic damage more.`;
export const CURSE_KEEPS =
  "On a failed saving throw the target is cursed, in the way chosen with the casting. An ability: Disadvantage on checks and saving throws made with it. Worse attacks: Disadvantage on attack rolls against the caster. Lost turns: as each of their turns begins the app rolls a Wisdom saving throw, and a failed one leaves them nothing but the Dodge action. " +
  "Deeper wounds: 1d8 Necrotic damage more whenever the caster damages them with an attack roll or a spell. With a level 4 spell slot it is held for up to 10 minutes; from level 5 nobody concentrates on it, and it lasts 8 hours, from level 7 a day, and at level 9 until something ends it.";

// ---- Enlarge/Reduce ---------------------------------------------------------------------------

export const RESIZE = "Enlarge/Reduce";
export const SIZINGS = ["Enlarge", "Reduce"] as const;
export const sizeLeaves = (choice = ""): readonly Leaves[] => (choice === "Enlarge" ? [minute("enlarged")] : choice === "Reduce" ? [minute("reduced")] : []);
export const SIZE_DIE = 4;
const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"] as const;
export type SizeWord = (typeof SIZES)[number];
/** How many times somebody has come apart in two: an ooze's Split (docs/rulebook.md R233). */
const apartTimes = (on: readonly Given[], personId: number): number => on.reduce((n, g) => n + (g.what === "split" && g.personId === personId ? (g.amount ?? 1) : 0), 0);
/** "The target's size increases by one category", or decreases by one. Each time somebody comes apart takes one more off. */
export function sizeNow(on: readonly Given[], personId: number, size: SizeWord): SizeWord {
  const by = (on.some((g) => g.what === "enlarged" && g.personId === personId) ? 1 : 0) - (on.some((g) => g.what === "reduced" && g.personId === personId) ? 1 : 0) - apartTimes(on, personId);
  return SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(size) + by))]!;
}
/** Why a Strength check or saving throw of theirs has Advantage, or Disadvantage. */
export const sizeLean = (on: readonly Given[], personId: number): { better: string[]; worse: string[] } => ({
  better: on.filter((g) => g.what === "enlarged" && g.personId === personId).map((g) => `${g.source}: Advantage on Strength checks and saving throws.`),
  worse: on.filter((g) => g.what === "reduced" && g.personId === personId).map((g) => `${g.source}: Disadvantage on Strength checks and saving throws.`),
});
export const largerWhy = (source: string): string => `${source}: 1d${SIZE_DIE} more damage, for their size.`;
export const smallerWhy = (source: string, off: number): string => `${source}: 1d${SIZE_DIE} less damage, a ${off}, for their size.`;
export const SIZE_KEEPS =
  "Somebody on the caster's own side makes no saving throw; anybody else is spared by one that succeeds. Enlarge: one size larger, Advantage on Strength checks and saving throws, and 1d4 more damage with each attack that hits. Reduce: one size smaller, Disadvantage on those, and 1d4 less damage, never less than 1.";

// ---- all of them ------------------------------------------------------------------------------

/** What rides on a condition, and is gone when that is: "While Charmed", "the Frightened target must take the Dash action". */
export const RIDES: Readonly<Partial<Record<GivenId, GivenId>>> = { ruled: "charmed", swayed: "charmed", driven: "charmed", panicked: "frightened" };

/** Whether somebody on the caster's side takes the spell willingly, and makes no saving throw: "If the target is an unwilling creature, it can make a Constitution saving throw." */
export const takesWilling = (spell: string, choice: string): boolean => spell === RESIZE || spell === "Polymorph" || spell === "True Polymorph" || spell === SPHERE || (spell === CALM && choice === "Calm");

/** How the first line of a casting says what was chosen with it, where "for" would not do; nothing for any other spell. */
export function choseWords(spell: string, choice: string): string {
  if (spell === SUGGESTION || spell === MASS_SUGGESTION) return `, and suggests: ${choice[0]!.toLowerCase()}${choice.slice(1)}`;
  if (spell === EYEBITE || spell === CALM) return `, to leave them ${choice.toLowerCase()}`;
  if (spell === CURSE) return `, with the curse "${choice}"`;
  if (spell === RESIZE) return `, to ${choice.toLowerCase()} them`;
  if (choice === CARRIED) return `, ${CARRIED[0]!.toLowerCase()}${CARRIED.slice(1)}`;
  return "";
}

/** Why the turn of somebody confused holds no Bonus Action, and that of somebody cowed by a curse no action. */
export const confusedWhy = (source: string): string => `${source}: they can take no Bonus Action.`;
export const cowedWhy = (source: string): string => `${source}: they can do no more than guard themselves this turn (the Dodge action). Their move and their Bonus Action are theirs still.`;

/** Whose side somebody fights on now: their own, or that of whoever rules them, or has their body (docs/rulebook.md R276). */
export function sidesNow<F extends { personId: number; side: string }>(on: readonly Given[], fighters: readonly F[]): F[] {
  return fighters.map((f) => {
    const by = on.find((g) => (g.what === "ruled" || g.what === "possessed") && g.personId === f.personId)?.by;
    const side = by === undefined ? undefined : fighters.find((x) => x.personId === by)?.side;
    return side !== undefined && side !== f.side ? { ...f, side } : f;
  });
}

/**
 * Whether one leaves the other alone of their own accord: somebody indifferent to a side harms nobody of it, and nobody
 * on the side of whoever charmed or calmed somebody strikes at them, since that would end it. What the player presses is
 * the player's.
 */
export function atPeace(on: readonly Given[], me: number, other: number, sideOf: (id: number) => string | undefined): boolean {
  // What clings to somebody, or has closed around them, goes on at that one (docs/rulebook.md R222).
  if (tiedElsewhere(on, me, other)) return true;
  return on.some(
    (g) =>
      (g.what === "indifferent" && g.personId === me && sideOf(g.by) === sideOf(other)) ||
      ((g.what === "indifferent" || g.what === "swayed" || (g.what === "charmed" && g.allies === true)) && g.personId === other && sideOf(g.by) === sideOf(me)),
  );
}

/** Whoever makes no Opportunity Attack at somebody of this side: ruled, swayed or indifferent by somebody on it. */
export const letsPass = (on: readonly Given[], me: number, runner: number, sideOf: (id: number) => string | undefined): boolean =>
  on.some((g) => g.personId === me && (g.what === "ruled" || g.what === "swayed" || g.what === "indifferent") && sideOf(g.by) === sideOf(runner));
