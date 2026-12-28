// Playing by the rule book, the Full way: resting.
//
// Pure rules, with no server and no screen in them. Each is one of the
// book's sentences:
//
// - rules-glossary/rules-definitions/short-rest: an hour of quiet, started
//   with at least 1 Hit Point. "You can spend one or more of your Hit Point
//   Dice to regain Hit Points. For each Hit Point Die you spend in this way,
//   roll the die and add your Constitution modifier to it. You regain Hit
//   Points equal to the total (minimum of 1 Hit Point). You can decide to
//   spend an additional Hit Point Die after each roll."
// - rules-glossary/rules-definitions/long-rest: at least eight hours, started
//   with at least 1 Hit Point. "You regain all lost Hit Points and all spent
//   Hit Point Dice." "Finishing a Long Rest removes 1 of your Exhaustion
//   levels." Both rests are stopped by rolling Initiative.
// - playing-the-game/damage-and-healing/temporary-hit-points/duration: they
//   "last until they're depleted or you finish a Long Rest".
// - Spell slots come back as each class's own feature says: with a Long Rest,
//   and Pact Magic's with a Short Rest too (src/shared/rulebook-spells.ts).
//
// Like everything else in Full, nothing about a rest is stored. The Hit Point
// Dice someone has left are read back from the rests in the story's lines.

import { eventNumbers, type BookEvent, type Stood } from "./rulebook-full.ts";
import { signed } from "./rulebook-play.ts";

export type RestKind = "short" | "long";

export const REST_NAME: Readonly<Record<RestKind, string>> = { short: "Short Rest", long: "Long Rest" };

/** What a rest did for one of the people who took it. */
export interface RestResult {
  personId: number;
  name: string;
  /** A Short Rest: each Hit Point Die spent, as it rolled. */
  dice: number[];
  /** The size of their Hit Point Die, or 0 with none on the sheet. */
  die: number;
  /** Their Constitution modifier, added to each die. */
  con: number;
  /** Hit Point Dice they have after the rest, of how many on the sheet. */
  diceLeft: number;
  diceOf: number;
  /** What the rest did to their Hit Points, when it did anything. */
  book?: BookEvent;
  stood?: Stood;
  /** A Long Rest: the spell they were concentrating on, which sleep ended. */
  dropped?: string;
  /** Spell slots came back: all of them with a Long Rest, Pact Magic's with a Short Rest. */
  slots?: boolean;
  /** On a line written before the app changed the card itself: the level of Exhaustion a card of theirs carried, for the player to change by hand. */
  exhaustion?: number;
  /**
   * The rest took one level of Exhaustion off a card of theirs (docs/rulebook.md R125): the level it had, and the level
   * it has now, 0 when the card ended. `stays`: by the player's word it took none, since hunger or thirst keeps it.
   */
  eased?: Eased;
  /** Heroic Inspiration somebody who rested with them gave them as it ended: who, and by which feature. */
  heart?: { by: number; who: string; feature: string };
  /** A Long Rest: what a feature of theirs had made, which falls apart as it ends. */
  gone?: string[];
  /** What came back of their class's features, each in a few words: "Second Wind: 1 use back". Left out when nothing was spent. */
  back?: string[];
}

/** A rest, kept with the dice line it made. */
export interface RestRoll {
  kind: RestKind;
  /** Everyone who rested, by person id. */
  people: number[];
  results: RestResult[];
}

/** What a rest did to somebody's Exhaustion. */
export interface Eased {
  from: number;
  to: number;
  stays?: true;
}

/**
 * What the screen sends: which rest, who takes it, and for a Short Rest how many Hit Point Dice each may spend.
 * `keeps`: their Exhaustion comes of hunger or thirst, and the rest takes no level of it off.
 */
export interface RestRequest {
  kind: RestKind;
  people: { personId: number; dice?: number; keeps?: boolean }[];
}

/** What the play screen knows about one person and a rest. */
export interface RestView {
  personId: number;
  name: string;
  own: boolean;
  /** Empty when they can rest; otherwise why not. */
  why: string;
  hp: number;
  max: number;
  /** Their Hit Point Dice, or nothing with none on the sheet. */
  hitDice: { die: number; left: number; of: number; con: number } | null;
  /** The level of Exhaustion a card of theirs carries, which a Long Rest takes one off. Left out with none. */
  exhaustion?: number;
  /** A Short Rest takes a level of Exhaustion off them as well: a Ranger's Tireless. */
  tireless?: true;
}

// ---- Exhaustion ----------------------------------------------------------------------

/** The name of a card of Exhaustion at one level. Level 1 is the plain name, as the form that gives the card writes it. */
export const exhaustionName = (level: number): string => (level <= 1 ? "Exhaustion" : `Exhaustion ${level}`);

/** What a rest does to a level of Exhaustion: one off, and nothing with hunger or thirst behind it. */
export const easedBy = (level: number, keeps: boolean): Eased => (keeps ? { from: level, to: level, stays: true } : { from: level, to: Math.max(0, level - 1) });

/** What the rest's line says of it, which the narrator reads too. */
export function easedSays(name: string, e: Eased): string {
  if (e.stays) return `${name}'s Exhaustion stays at level ${e.from}: hunger or thirst keeps it.`;
  return e.to === 0 ? `${name}'s Exhaustion ends with the rest.` : `The rest takes one level of Exhaustion off ${name}: level ${e.from} is level ${e.to} now.`;
}

/** What the form says of it before the rest is taken. */
export const easedPlan = (level: number, keeps: boolean): string =>
  keeps ? `Exhaustion ${level}: it stays, since hunger or thirst keeps it.` : level <= 1 ? "Exhaustion 1: the rest ends it, and the card is taken off them." : `Exhaustion ${level}: the rest takes one level off, and the card reads ${exhaustionName(level - 1)} after it.`;

/** The tick that keeps it, on the form. */
export const KEEPS_LABEL = "It comes of hunger or thirst, and stays";

// ---- Hit Point Dice ------------------------------------------------------------------

/**
 * Hit Point Dice spent and not yet back, read from the rests of a story in
 * order: a Short Rest spends them, a Long Rest returns them all.
 */
export function hitDiceSpent(rests: readonly RestRoll[], personId: number): number {
  let spent = 0;
  for (const rest of rests) {
    const mine = rest.results.find((r) => r.personId === personId);
    if (!mine) continue;
    spent = rest.kind === "long" ? 0 : spent + mine.dice.length;
  }
  return spent;
}

/** A line of the story, as far as Hit Point Dice go: a rest, or something used that spent some outside one. */
export interface HitDiceLine {
  rest?: RestRoll;
  /** `hitDieOf`: it spent one of this person's, whoever used it. */
  use?: { personId: number; hitDice?: number; hitDieOf?: number };
}

/**
 * Hit Point Dice spent and not yet back, read from a story's lines in order:
 * a Short Rest spends them, so does what spends one outside a rest (a
 * Warlock's Lifedrinker), and a Long Rest returns them all.
 */
export function hitDiceGone(lines: readonly HitDiceLine[], personId: number): number {
  let spent = 0;
  for (const l of lines) {
    if (l.use?.personId === personId) spent += Math.max(0, l.use.hitDice ?? 0);
    if (l.use?.hitDieOf === personId) spent += 1;
    const mine = l.rest?.results.find((r) => r.personId === personId);
    if (l.rest && mine) spent = l.rest.kind === "long" ? 0 : spent + mine.dice.length;
  }
  return spent;
}

/** What one Hit Point Die gives back: the roll plus the Constitution modifier, and never less than 1. */
export function hitDieHeals(rolled: number, con: number): number {
  return Math.max(1, rolled + con);
}

/**
 * Spends up to `ask` Hit Point Dice, one at a time. The book lets you decide
 * after each roll whether to spend another, so the app stops as soon as they
 * are at their Hit Point maximum and no die is wasted.
 */
export function spendHitDice(opts: { hp: number; max: number; die: number; con: number; ask: number; roll: (sides: number) => number }): { dice: number[]; healed: number } {
  const dice: number[] = [];
  let healed = 0;
  while (dice.length < opts.ask && opts.hp + healed < opts.max) {
    const rolled = opts.roll(opts.die);
    dice.push(rolled);
    healed += hitDieHeals(rolled, opts.con);
  }
  return { dice, healed };
}

// ---- the line a rest leaves in the story ------------------------------------------------

const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * How a rest's line begins, as the narrator reads it: who rested and for how
 * long. It carries no word of Hit Point Dice or spell slots; what the rest
 * mended follows it in the same words as any other healing.
 */
export function restHead(rest: Pick<RestRoll, "kind" | "results">): string {
  const who = listed(rest.results.map((r) => r.name));
  const verb = rest.results.length === 1 ? "rests" : "rest";
  return rest.kind === "short"
    ? `Short Rest. ${who} ${verb} for an hour, doing nothing strenuous, and nothing breaks it.`
    : `Long Rest. ${who} ${verb} for at least eight hours, most of them asleep, and nothing breaks it.`;
}

/** The numbers of one person's rest, for the player's screen only. */
export function restNumbers(kind: RestKind, r: RestResult): string {
  const parts: string[] = [];
  if (kind === "short") {
    if (r.dice.length > 0) {
      const each = r.dice.map((d) => `${d}${r.con === 0 ? "" : ` ${r.con > 0 ? "+" : "\u2212"} ${Math.abs(r.con)}`}`).join(", ");
      parts.push(`${r.dice.length} Hit Point ${r.dice.length === 1 ? "Die" : "Dice"} (d${r.die}${r.con === 0 ? "" : signed(r.con)}): ${each}`);
    } else {
      parts.push("no Hit Point Die spent");
    }
  }
  if (r.book && r.stood) parts.push(eventNumbers(r.book, r.stood));
  if (r.diceOf > 0) parts.push(kind === "long" ? `all ${r.diceOf} Hit Point Dice are back` : `${r.diceLeft} of ${r.diceOf} Hit Point Dice left`);
  if (r.slots) parts.push(kind === "long" ? "spell slots and the day's spells are back" : "Pact Magic slots are back");
  for (const line of r.back ?? []) parts.push(line);
  if (r.heart) parts.push(`Heroic Inspiration from ${r.heart.who} (${r.heart.feature})`);
  if (r.gone && r.gone.length > 0) parts.push(`what they had made falls apart: ${listed(r.gone)}`);
  if (r.eased && !r.eased.stays) parts.push(r.eased.to === 0 ? "the Exhaustion card is taken off them" : `the card reads ${exhaustionName(r.eased.to)} now`);
  // A line written before the app changed the card itself.
  if (r.exhaustion) parts.push(`Exhaustion ${r.exhaustion} is on their card, and a Long Rest takes one level off: change the card`);
  const text = parts
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(". ");
  return `${r.name}: ${text}.`;
}

/** What a rest will do, said before the button is pressed. */
export function restPlan(kind: RestKind): string {
  return kind === "short"
    ? "An hour of quiet. Each Hit Point Die spent gives back its roll plus their Constitution modifier, at least 1, and the app stops spending as soon as someone is at full Hit Points. Pact Magic slots come back, and anyone knocked out comes round."
    : "At least eight hours, six of them asleep. All lost Hit Points and all spent Hit Point Dice come back, Temporary Hit Points end, spell slots and the day's spells come back, nobody is still concentrating on a spell, and one level of Exhaustion comes off whoever has it.";
}
