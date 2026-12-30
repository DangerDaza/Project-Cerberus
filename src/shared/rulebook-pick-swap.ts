// When the choices a class has someone make may change (docs/rulebook.md R85). The owner: "we start with the rules as
// rigid as possible then make them lose not the other way around". Each feature says it for itself, or says nothing:
//
// - with a new level, one: a Fighter's Fighting Style ("Whenever you gain a Fighter level, you can replace the feat you
//   chose"), a Paladin's and a Ranger's Fighting Style cantrips, Metamagic ("you can replace one of your Metamagic
//   options with one you don't know"), Eldritch Invocations ("you can replace one of your invocations with another one
//   for which you qualify"), Mystic Arcanum ("you can replace one of your arcanum spells"), and a Lore Bard's Magical
//   Discoveries ("you can replace one of the spells").
// - after a Long Rest, one: the forms of Wild Shape ("you can replace one of your known forms"), and Spell Mastery
//   ("replace one of those spells").
// - after a Long Rest: a Land Druid's land ("Whenever you finish a Long Rest, choose one type of land").
// - after a Short or a Long Rest: Hunter's Prey and Defensive Tactics ("you can replace the chosen option with the
//   other one"), and the cantrips and rituals of a Warlock's Book of Shadows ("you conjure forth a book in your hand
//   at the end of a Short or Long Rest", "When the book appears, choose three cantrips, and choose two level 1 spells
//   that have the Ritual tag").
// - at any time: a Warlock's pact weapon ("As a Bonus Action, you can conjure a pact weapon in your hand") and the
//   damage it deals ("Whenever you attack with the bonded weapon").
// - never, since the book has no sentence that changes them: a Divine or Primal Order, a Paladin's and a Ranger's
//   Fighting Style feat, a Lore Bard's three skills, Blessed Strikes, Elemental Fury, a Draconic Sorcerer's damage
//   type, and Signature Spells.
//
// Weapon masteries have a rule of their own (rulebook-mastery-swap.ts). Answering a question that is still open, at
// the start or when a level adds a place, replaces nothing and is free. Pure: the server refuses by it, and the
// questions of a new level show by it what can be unticked.

import { classKeyOf } from "./rulebook-classes.ts";
import { INVOCATIONS, PICK_IDS, type PickId, type Picks } from "./rulebook-picks.ts";

/** When a choice lets what was chosen be replaced. */
export type PickWhen = "never" | "level-one" | "rest-one" | "rest-any" | "short-any";

const LEVEL_ONE: readonly PickId[] = ["style-cantrips", "metamagic", "invocations", "discoveries", "arcanum-6", "arcanum-7", "arcanum-8", "arcanum-9"];
const BY_REST: Partial<Record<PickId, PickWhen>> = {
  forms: "rest-one",
  "mastery-1": "rest-one",
  "mastery-2": "rest-one",
  land: "rest-any",
  prey: "short-any",
  tactics: "short-any",
  "tome-cantrips": "short-any",
  "tome-rituals": "short-any",
};
/** What the book lets change whenever they like. */
const FREE: readonly PickId[] = ["pact-weapon", "pact-damage"];

/**
 * When a class's choice may change. Nothing for the weapons they have the mastery of, which another rule holds, and
 * nothing for what changes at any time.
 */
export function pickWhen(cls: string, id: PickId): PickWhen | undefined {
  if (id === "masteries" || FREE.includes(id)) return undefined;
  if (id === "style") return classKeyOf(cls) === "fighter" ? "level-one" : "never";
  if (LEVEL_ONE.includes(id)) return "level-one";
  return BY_REST[id] ?? "never";
}

const GROUP: Partial<Record<PickId, string>> = {
  "arcanum-6": "arcanum",
  "arcanum-7": "arcanum",
  "arcanum-8": "arcanum",
  "arcanum-9": "arcanum",
  "mastery-1": "spell-mastery",
  "mastery-2": "spell-mastery",
  // One book: "When the book appears, choose three cantrips, and choose two level 1 spells".
  "tome-cantrips": "tome",
  "tome-rituals": "tome",
};
/** The choices that are one feature in the book share one replacement: "one of your arcanum spells", "one of those spells". */
export const pickGroup = (id: PickId): string => GROUP[id] ?? id;
/** Every group there is, for reading what a sheet keeps. */
export const PICK_GROUPS: readonly string[] = [...new Set(PICK_IDS.map(pickGroup))];

/** When they last finished a Long Rest, and a rest of either kind, in any story of the world. */
export interface Rested {
  long?: string | undefined;
  any?: string | undefined;
}

/** How many saved answers may be taken off: `gained` is how many levels higher the sheet now is, `at` when the choice last changed. */
export function pickSwaps(when: PickWhen | undefined, saved: number, gained: number, rested: Rested, at: string | undefined): number {
  if (!when) return saved;
  if (when === "never") return 0;
  if (when === "level-one") return Math.max(0, gained);
  const rest = when === "short-any" ? rested.any : rested.long;
  if (!rest || rest <= (at ?? "")) return 0;
  return when === "rest-one" ? 1 : saved;
}

const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** A question the sheet is asked as it stands: what its feature is called, and each option's name by its id. */
export interface PickAsked {
  id: PickId;
  feature: string;
  names: Readonly<Record<string, string>>;
  /** An option that asks for another of the same question, by their ids: an Eldritch Invocation and its prerequisite. */
  needs?: Readonly<Record<string, string>>;
}

/** What one question about a change needs. */
export interface PickSwapAsk {
  cls: string;
  /** The level saved, and the level the sheet now says. */
  from: number;
  to: number;
  saved: Picks;
  next: Picks;
  /**
   * The questions the sheet is asked now. A saved answer to a question that is no longer asked (another subclass, a
   * Fighting Style that brings no cantrips) was not replaced: the question went away.
   */
  asked: readonly PickAsked[];
  rested?: Rested;
  /** When each group last changed. */
  at?: Readonly<Record<string, string>> | undefined;
}

/**
 * An invocation kept from before its cantrip was asked for, which now has one: nothing was replaced
 * (docs/rulebook.md R190).
 */
const named = (id: string, was: readonly string[], now: readonly string[]): boolean => unnamed(id) && now.some((x) => x.startsWith(`${id}:`) && !was.includes(x));
const unnamed = (id: string): boolean => INVOCATIONS.some((i) => i.id === id && i.cantrip !== undefined);

interface GroupState {
  group: string;
  when: PickWhen;
  feature: string;
  /** How many answers of the group are saved, and the names of those that are gone. */
  saved: number;
  gone: string[];
}

function groupsOf(cls: string, saved: Picks, next: Picks, asked: readonly PickAsked[]): GroupState[] {
  const out = new Map<string, GroupState>();
  for (const ask of asked) {
    const when = pickWhen(cls, ask.id);
    const was = saved[ask.id] ?? [];
    if (!when || was.length === 0) continue;
    const now = next[ask.id] ?? [];
    const group = pickGroup(ask.id);
    const state = out.get(group) ?? { group, when, feature: ask.feature, saved: 0, gone: [] };
    state.saved += was.length;
    state.gone.push(...was.filter((id) => !now.includes(id) && !named(id, was, now)).map((id) => ask.names[id] ?? id));
    out.set(group, state);
  }
  return [...out.values()];
}

/** Why a sheet's class choices cannot go from what is saved to what is asked, or nothing when they can. */
export function pickSwapProblem(ask: PickSwapAsk): string {
  // "You can't replace an invocation if it's a prerequisite for another invocation that you have."
  for (const q of ask.asked) {
    const now = ask.next[q.id] ?? [];
    for (const gone of (ask.saved[q.id] ?? []).filter((id) => !now.includes(id))) {
      const leans = now.find((id) => q.needs?.[id] === gone);
      if (leans) return `${q.feature}: ${q.names[gone] ?? gone} cannot be replaced while they have ${q.names[leans] ?? leans}, which asks for it.`;
    }
  }
  for (const g of groupsOf(ask.cls, ask.saved, ask.next, ask.asked)) {
    const at = ask.at?.[g.group];
    const may = pickSwaps(g.when, g.saved, ask.to - ask.from, ask.rested ?? {}, at);
    if (g.gone.length <= may) continue;
    const stay = `${listed(g.gone)} ${g.gone.length === 1 ? "stays" : "stay"}`;
    const off = `${listed(g.gone)} were taken off.`;
    if (g.when === "never") return `${g.feature} is chosen once, and the rule book has no way to change it. ${stay}.`;
    if (g.when === "level-one") {
      return may === 0
        ? `${g.feature}: one choice is replaced when they gain a level, and not between levels. ${stay} until then.`
        : `${g.feature}: a new level lets one choice be replaced, and not more. ${off}`;
    }
    if (g.when === "rest-one") {
      return may === 0
        ? `${g.feature}: one choice is replaced when they finish a Long Rest${at ? ", and they have finished none since the last one was replaced" : ""}. ${stay} until then.`
        : `${g.feature}: a Long Rest lets one choice be replaced, and not more. ${off}`;
    }
    const rest = g.when === "short-any" ? "a Short or a Long Rest" : "a Long Rest";
    return `${g.feature} is chosen again when they finish ${rest}${at ? ", and they have finished none since it was last chosen" : ""}. ${stay} until then.`;
  }
  return "";
}

/**
 * When each group that goes by a rest last changed, for the sheet to keep: moved on when an answer of it was taken off
 * or the first were given. Nothing is kept for a choice that goes by the level, or never changes.
 */
export function pickTimes(cls: string, saved: Picks | undefined, next: Picks, asked: readonly PickAsked[], at: Readonly<Record<string, string>> | undefined, now: string): Record<string, string> {
  const out: Record<string, string> = {};
  const done = new Set<string>();
  for (const ask of asked) {
    const when = pickWhen(cls, ask.id);
    if (when !== "rest-one" && when !== "rest-any" && when !== "short-any") continue;
    const group = pickGroup(ask.id);
    if (done.has(group)) continue;
    const ids = asked.filter((a) => pickGroup(a.id) === group).map((a) => a.id);
    const was = ids.flatMap((id) => (saved?.[id] ?? []).map((x) => `${id}/${x}`));
    const is = ids.flatMap((id) => (next[id] ?? []).map((x) => `${id}/${x}`));
    if (is.length === 0) continue;
    done.add(group);
    const changed = was.length === 0 || was.some((x) => !is.includes(x));
    const time = changed ? now : at?.[group];
    if (time) out[group] = time;
  }
  return out;
}

// ---- what the questions of a new level show -------------------------------------------------------

/**
 * What a screen needs to hold a person's class choices to their saved sheet: the answers saved, how many of each
 * group may be taken off now and with one level more, and what to say under each question. The server works it out.
 */
export interface PickHold {
  picks: Picks;
  now: Record<string, number>;
  rising: Record<string, number>;
  says: Partial<Record<PickId, string>>;
  saysRising: Partial<Record<PickId, string>>;
}

function words(when: PickWhen, may: number, saved: number, rising: boolean): string {
  const one = saved === 1 ? "it" : "one that is saved";
  if (when === "never") return "Chosen once: it stays as saved.";
  if (when === "level-one") return rising ? `With the new level, ${one} can be replaced.` : `${one === "it" ? "It" : "One that is saved"} can be replaced when they gain a level.`;
  if (when === "rest-one") return may > 0 ? `They have finished a Long Rest: ${one} can be replaced.` : `${one === "it" ? "It" : "One that is saved"} can be replaced after a Long Rest.`;
  if (when === "rest-any") return may > 0 ? "They have finished a Long Rest: it can be chosen again." : "It stays as saved until they finish a Long Rest.";
  if (saved > 1) return may > 0 ? "They have finished a rest: these can be chosen again." : "These stay as saved until they finish a Short or a Long Rest.";
  return may > 0 ? "They have finished a rest: it can be changed." : "It stays as saved until they finish a Short or a Long Rest.";
}

/** The hold on one person's class choices, or nothing when none is saved. `ids`: the picks their sheet is asked. */
export function pickHold(cls: string, saved: Picks, ids: readonly PickId[], rested: Rested, at: Readonly<Record<string, string>> | undefined): PickHold | undefined {
  const hold: PickHold = { picks: {}, now: {}, rising: {}, says: {}, saysRising: {} };
  const count: Record<string, number> = {};
  const held = ids.filter((id) => pickWhen(cls, id) && (saved[id] ?? []).length > 0);
  if (held.length === 0) return undefined;
  for (const id of held) count[pickGroup(id)] = (count[pickGroup(id)] ?? 0) + saved[id]!.length;
  for (const id of held) {
    const when = pickWhen(cls, id)!;
    const group = pickGroup(id);
    hold.picks[id] = [...saved[id]!];
    hold.now[group] = pickSwaps(when, count[group]!, 0, rested, at?.[group]);
    hold.rising[group] = pickSwaps(when, count[group]!, 1, rested, at?.[group]);
    hold.says[id] = words(when, hold.now[group]!, count[group]!, false);
    hold.saysRising[id] = words(when, hold.rising[group]!, count[group]!, true);
  }
  return hold;
}

/**
 * Whether another answer that is ticked asks for this one: "You can't replace an invocation if it's a prerequisite for
 * another invocation that you have." It stays ticked while the other is.
 */
export const askedFor = (id: PickId, answers: Picks, option: string): boolean =>
  id === "invocations" && INVOCATIONS.some((i) => i.needs === option && (answers.invocations ?? []).includes(i.id));

/** Whether a saved answer can be unticked, with the answers as they stand. One that is not saved yet always can. */
export function canUntick(hold: PickHold | undefined, phase: "now" | "rising", answers: Picks, id: PickId, option: string): boolean {
  if (!hold || !(hold.picks[id] ?? []).includes(option) || (id === "invocations" && unnamed(option))) return true;
  const group = pickGroup(id);
  let gone = 0;
  for (const [other, saved] of Object.entries(hold.picks) as [PickId, string[]][]) {
    if (pickGroup(other) !== group) continue;
    gone += saved.filter((x) => !(answers[other] ?? []).includes(x) && !named(x, saved, answers[other] ?? [])).length;
  }
  return gone < (hold[phase][group] ?? 0);
}
