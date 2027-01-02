// The shared base of the Reactions that answer something just done to somebody (docs/rulebook.md R148).
//
// playing-the-game/actions/reactions: "A Reaction is an instant response to a trigger of some kind, which can occur
// on your turn or on someone else's."
//
// Every Reaction is a row of one table, and a row says five things: what sets it off, who may take it, what they
// have to see and how near it has to be, what it is (a spell to cast or a feature to use), and what it would come to.
// The rest is the same for all of them and is done in one place (src/server/rulebook/answer.ts): the app stops when
// one is set off, offers it to whoever has it and still has their Reaction, takes what it costs, and carries on. A
// Reaction that is new to the app is a new row here, and no new code there.
//
// Pure: no database, no AI.

import { deflects, shieldWould, type ANSWER_IDS } from "./rulebook-answers.ts";
import { bardicDie } from "./rulebook-classes.ts";
import { inkWould } from "./rulebook-ink.ts";
import { signed } from "./rulebook-play.ts";

/** What sets a Reaction off: an attack roll that hit (or Magic Missile), damage taken, harm that got at them whether it did anything or not, or a spell being cast. */
export type Trigger = "hit" | "hurt" | "met" | "cast";

/** What has just been done to somebody, as a Reaction reads it. */
export interface Moment {
  /** Who did it, and who it was done to. For a spell being cast, whoever takes the Reaction. */
  by: string;
  to: string;
  /** The attack rolls that hit them, in order: usually one, more for a spell of several rays. */
  hits: readonly { total: number; ac: number; rolled20: boolean }[];
  /** Darts of Magic Missile flew at them. */
  darts?: true;
  /** The damage of the first of those hits, or of the whole spell, before any Resistance, and of what kinds. */
  dealt: number;
  kinds: readonly string[];
  /** The spell it was, when it was one, and the level it was cast at. */
  spell?: string;
  level?: number;
  /** It was an attack made by hand, not from a distance. */
  melee?: true;
  /** It was an attack roll made from a distance, with a spell or without. */
  shot?: true;
}

/** Whoever would take the Reaction, as far as the words need them. */
export interface Reactor {
  level: number;
  /** Their Monk level, or 0. */
  monk: number;
  dex: number;
  con: number;
  /** The saving throw their spell asks for, and what it does with the slot it would be cast with. */
  dc?: number;
  damage?: string;
  /** The spell is theirs to cast as often as they like: no spell slot, and nothing that is counted by the day. */
  spare?: true;
  /** What set it off brings them down, as it stands. */
  down?: true;
  /** What their stat block's Reaction adds to their Armor Class, where they hold a weapon to do it with. */
  guard?: number;
  /** What it takes off the damage, in dice: "1d10 + 6". */
  off?: string;
  /** What was done has them come apart. */
  parts?: true;
  /** They are under water, and go off from there as they let their ink out. */
  sunk?: "goes" | "stays";
  /** Whom it is done with or to. For an ally who takes the blow: their Armor Class, the Hit Points they have, and whether somebody strikes as the two change places. */
  mark?: { who: string; ac?: number; hp?: number; opens?: true };
}

export interface ReactionRule {
  id: (typeof ANSWER_IDS)[number];
  name: string;
  on: Trigger;
  /** Whoever it was done to, anybody on their side, whoever a familiar serves, or whatever guards the one who wears its amulet. */
  who: "target" | "side" | "holder" | "guard";
  /** "act": a Reaction of their stat block by this name (rulebook-retorts.ts). */
  is: "spell" | "feature" | "act";
  /**
   * When it comes. "before": what set it off is made again with the Reaction in it, on the same dice. "after": what
   * set it off stands, and whoever it brought down takes no Reaction.
   */
  order: "before" | "after";
  /** How it answers a spell, where that is another way than an attack. "never": the app does not offer it there. */
  spells?: "before" | "after" | "never";
  /** They have to see whoever did it. */
  sees?: true;
  /** How far off whoever did it may be, on a map. */
  feet?: number;
  /** Only for something that did damage. */
  harm?: true;
  /** A spell that does more from a higher spell slot is offered once for each level there is to spend. */
  grows?: true;
  /** It is aimed at whoever set it off. */
  back?: true;
  fits?(m: Moment, r: Reactor): boolean;
  would(m: Moment, r: Reactor): string;
  /**
   * What it is worth to somebody the app plays, in Hit Points saved or taken, or 0 when they let the moment go by
   * (docs/rulebook.md R230). Left out: the app does not choose it by itself.
   */
  worth?(m: Moment, r: Reactor): number;
}

/** A blow that misses after all does no damage, and nothing else of it happens either. */
const turned = (m: Moment, by: number): number => (m.hits.length > 0 && m.hits.every((h) => shieldWould(h, by).misses) ? m.dealt + 1 : 0);

/**
 * What it is worth to have a spell come to nothing. A small one is let by, by whoever has only so many of these to
 * cast: what they have left is for a Fireball (docs/rulebook.md, pick 1487).
 */
const unmade = (m: Moment, r: Reactor): number => ((m.level ?? 0) >= (r.spare ? 1 : 3) ? 10 * (m.level ?? 0) : 0);

const PARRIES: Pick<ReactionRule, "on" | "who" | "is" | "order" | "spells" | "fits" | "would"> = {
  on: "hit",
  who: "target",
  is: "act",
  order: "before",
  spells: "never",
  fits: (m, r) => m.melee === true && r.guard !== undefined && m.hits.length > 0,
  would: (m, r) => shieldWould(m.hits[0]!, r.guard).words,
};

/**
 * What a Goblin Boss saves by having an ally take the blow: all of it where the ally's armor turns it, less where the
 * ally is hurt, and less again where it kills them. Where somebody gets to strike as the two change places nothing is
 * saved by it, and only one whom the blow would bring down does it all the same (docs/rulebook.md, pick 1490).
 */
function passed(m: Moment, r: Reactor): number {
  const hit = m.hits[0];
  if (!hit || !r.mark || m.dealt <= 0 || (r.mark.opens && !r.down)) return 0;
  const turns = !hit.rolled20 && hit.total < (r.mark.ac ?? 0);
  return m.dealt * (turns ? 1 : (r.mark.hp ?? 0) > m.dealt ? 0.9 : 0.8) * (r.mark.opens ? 0.5 : 1);
}

/** What Shield would do to all that hit them. */
function shielded(m: Moment): string {
  if (m.darts) return "No dart would do any damage.";
  if (m.hits.length === 1) return shieldWould(m.hits[0]!).words;
  const off = m.hits.filter((h) => shieldWould(h).misses).length;
  return off === 0 ? `All ${m.hits.length} would still hit.` : off === m.hits.length ? `All ${off} would miss.` : `${off} of the ${m.hits.length} that hit would miss.`;
}

/** What the die of Cutting Words is likely to save, where it is more likely than not to turn the attack. */
function cuts(m: Moment, r: Reactor): number {
  const [hit, die] = [m.hits[0], bardicDie(r.level)];
  if (!hit || hit.rolled20) return 0;
  const odds = Math.max(0, die - (hit.total - hit.ac)) / die;
  return odds >= 0.5 ? odds * m.dealt : 0;
}

/** In the order they are offered in. */
export const REACTIONS: readonly ReactionRule[] = [
  { id: "shield", name: "Shield", on: "hit", who: "target", is: "spell", order: "before", would: shielded, worth: (m) => (m.darts ? m.dealt + 1 : turned(m, 5)) },
  { id: "uncanny-dodge", name: "Uncanny Dodge", on: "hit", who: "target", is: "feature", order: "before", sees: true, harm: true, would: (m) => `Its ${m.dealt} damage would be halved, to ${Math.floor(m.dealt / 2)}.`, worth: (m) => Math.ceil(m.dealt / 2) },
  { id: "deflect-attacks", name: "Deflect Attacks", on: "hit", who: "target", is: "feature", order: "before", harm: true, fits: (m, r) => deflects(m.kinds, r.monk), would: (m, r) => `1d10 ${signed(r.dex + r.monk)} would come off its ${m.dealt} damage.`, worth: (m, r) => Math.min(m.dealt, 5.5 + r.dex + r.monk) },
  { id: "superior-hunters-defense", name: "Superior Hunter's Defense", on: "hurt", who: "target", is: "feature", order: "before", spells: "after", harm: true, would: (m) => `Resistance against its ${m.dealt} damage, which halves it.`, worth: (m) => Math.ceil(m.dealt / 2) },
  { id: "stones-endurance", name: "Stone's Endurance", on: "hurt", who: "target", is: "feature", order: "before", spells: "after", would: (m, r) => `1d12 ${signed(r.con)} would come off its ${m.dealt} damage.`, worth: (m, r) => (m.dealt >= 5 ? Math.min(m.dealt, 6.5 + r.con) : 0) },
  { id: "storms-thunder", name: "Storm's Thunder", on: "hurt", who: "target", is: "feature", order: "after", feet: 60, would: (m) => `The ${m.spell ? "damage" : "hit"} stands, and ${m.by} takes 1d8 Thunder damage.`, worth: () => 4.5 },
  {
    id: "hellish-rebuke",
    name: "Hellish Rebuke",
    on: "hurt",
    who: "target",
    is: "spell",
    order: "after",
    sees: true,
    feet: 60,
    harm: true,
    grows: true,
    back: true,
    would: (m, r) => `The ${m.spell ? "damage" : "hit"} stands, and ${m.by} takes ${r.damage ?? "Fire"} damage, half with a Dexterity saving throw of ${r.dc}.`,
    worth: () => 8,
  },
  { id: "chain-resistance", name: "Investment of the Chain Master", on: "hurt", who: "holder", is: "feature", order: "before", spells: "never", harm: true, would: (m) => `${m.to} would have Resistance against its ${m.dealt} damage, which halves it.` },
  { id: "cutting-words", name: "Cutting Words", on: "hit", who: "side", is: "feature", order: "before", sees: true, feet: 60, would: (m, r) => `A d${bardicDie(r.level)} would come off the attack roll of ${m.hits[0]?.total}, which needs ${m.hits[0]?.ac}.`, worth: cuts },
  { id: "counterspell", name: "Counterspell", on: "cast", who: "side", is: "spell", order: "before", sees: true, feet: 60, back: true, would: (m, r) => `${m.by} makes a Constitution saving throw of ${r.dc}. Failed, ${m.spell} comes to nothing.`, worth: unmade },
  { id: "parry", name: "Parry", ...PARRIES, worth: (m, r) => turned(m, r.guard ?? 0) },
  // And a blow of their own, where it misses for that.
  { id: "riposte", name: "Riposte", ...PARRIES, worth: (m, r) => 2 * turned(m, r.guard ?? 0) },
  { id: "redirect-attack", name: "Redirect Attack", on: "hit", who: "target", is: "act", order: "before", sees: true, fits: (m, r) => m.hits.length > 0 && r.mark !== undefined, would: (m, r) => `${r.mark!.who} changes places with ${m.to} and is the target instead, with an Armor Class of ${r.mark!.ac}.`, worth: passed },
  { id: "reflexive-antennae", name: "Reflexive Antennae", on: "hit", who: "target", is: "act", order: "after", fits: (_, r) => r.mark !== undefined, would: (_, r) => `The hit stands, and rust may take what metal ${r.mark!.who} has.`, worth: () => 6 },
  { id: "deflect-missile", name: "Deflect Missile", on: "hit", who: "target", is: "act", order: "before", harm: true, fits: (m, r) => m.shot === true && r.off !== undefined && deflects(m.kinds, 0), would: (m, r) => `${r.off} would come off its ${m.dealt} damage.`, worth: (m) => (m.dealt >= 5 ? Math.min(m.dealt, 11.5) : 0) },
  // It is gone after that, and whoever is near where it comes out cannot see: worth it even where the blow lands, as long as it lives through it.
  { id: "whirlwind-of-sand", name: "Whirlwind of Sand", on: "hit", who: "target", is: "act", order: "before", fits: (m, r) => r.guard !== undefined && m.hits.length > 0, would: (m, r) => `${shieldWould(m.hits[0]!, r.guard).words} ${m.to} would be somewhere else then.`, worth: (m, r) => ((saves) => (r.down && saves === 0 ? 0 : saves + 5))(turned(m, r.guard ?? 0)) },
  // And what it adds stays until its own next turn, against whatever else comes.
  { id: "protection", name: "Protection", on: "hit", who: "guard", is: "act", order: "before", fits: (m, r) => r.guard !== undefined && m.hits.length > 0, would: (m, r) => `${m.to} would have ${r.guard} more Armor Class until its next turn. ${shieldWould(m.hits[0]!, r.guard).words}`, worth: (m, r) => turned(m, r.guard ?? 0) + 3 },
  // An enemy's comes by itself, whatever did it harm (src/server/rulebook/split.ts): the app weighs nothing here.
  { id: "split", name: "Split", on: "met", who: "target", is: "act", order: "after", fits: (_, r) => r.parts === true, would: (m) => `${m.to} comes apart in two, each one size smaller and with half the Hit Points.` },
  // And so does an enemy's ink (src/server/rulebook/ink.ts).
  { id: "ink-cloud", name: "Ink Cloud", on: "hurt", who: "target", is: "act", order: "after", harm: true, fits: (_, r) => r.sunk !== undefined, would: (m, r) => inkWould(m.to, r.sunk === "goes") },
];

export const reactionNamed = (id: string): ReactionRule | undefined => REACTIONS.find((r) => r.id === id);

const plain = (name: string): string => name.replace(/\u2019/g, "'").toLowerCase();
/** The row of a Reaction spell, by its name in the book. Feather Fall has none: the app cannot see anybody fall. */
export const reactionSpell = (name: string): ReactionRule | undefined => REACTIONS.find((r) => r.is === "spell" && plain(r.name) === plain(name));

/** Why a Reaction spell is not cast now: nothing has set it off. */
export function notSetOff(rule: ReactionRule): string {
  if (rule.on === "hurt") return `${rule.name} is a Reaction: it is cast the moment a creature damages its caster, at that creature, and nothing has just hurt them.`;
  if (rule.on === "hit") return `${rule.name} is a Reaction: it is cast the moment an attack roll hits its caster, or Magic Missile is cast at them. The fight stops and offers it then.`;
  return `${rule.name} is a Reaction: it is cast the moment an enemy casts a spell. The fight stops and offers it then.`;
}
