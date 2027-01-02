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
//   levels." Both rests are stopped by rolling Initiative, by casting a spell
//   other than a cantrip and by taking any damage, and a Long Rest by an hour
//   of exertion too. "An interrupted Short Rest confers no benefits."; of a
//   Long Rest, "If you rested at least 1 hour before the interruption, you
//   gain the benefits of a Short Rest."; and "the rest requires 1 additional
//   hour per interruption to finish."
// - the same: "After you finish a Long Rest, you must wait at least 16 hours
//   before starting another one."
// - character-origins, elf, Trance: "You can finish a Long Rest in 4 hours".
// - playing-the-game/damage-and-healing/temporary-hit-points/duration: they
//   "last until they're depleted or you finish a Long Rest".
// - Spell slots come back as each class's own feature says: with a Long Rest,
//   and Pact Magic's with a Short Rest too (src/shared/rulebook-spells.ts).
//
// Like everything else in Full, nothing about a rest is stored. The Hit Point
// Dice someone has left are read back from the rests in the story's lines.

import { diceKinds, eventNumbers, type BookEvent, type HitDice, type Stood } from "./rulebook-full.ts";
import { signed } from "./rulebook-play.ts";

export type RestKind = "short" | "long";

export const REST_NAME: Readonly<Record<RestKind, string>> = { short: "Short Rest", long: "Long Rest" };

/** What a rest did for one of the people who took it. */
export interface RestResult {
  personId: number;
  name: string;
  /** A Short Rest: each Hit Point Die spent, as it rolled. */
  dice: number[];
  /** The size of each die spent, where they have more than one size of them. */
  sizes?: number[];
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
  /** The rest did nothing for them, and this is what keeps the good of it from them: a curse (docs/rulebook.md R260). They are not among the line's `people`. */
  idle?: string;
  /** A Short Rest: what keeps them from regaining Hit Points, for which no Hit Point Die was spent. */
  barred?: string;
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
  /** They stayed awake through a Long Rest, in an elf's trance: no sleep ended a spell they hold. */
  awake?: true;
  /** What a feature of theirs gave back by itself as a Short Rest ended: Arcane Recovery and its like. */
  recovered?: Recovered;
}

/** A feature used once between Long Rests as a Short Rest ends, which the app uses for them: what it cost and gave, as a use of it says it. */
export interface Recovered {
  id: string;
  name: string;
  spent: { id: string; by: number }[];
  slots?: { level: number; by: number }[];
  /** In a few words, for the player: "Back: 1 of level 2." */
  says: string;
}

/** What breaks a rest, as the book lists it. Exertion breaks a Long Rest only. */
export const BREAKS = ["fight", "harm", "spell", "effort"] as const;
export type BrokenBy = (typeof BREAKS)[number];

/** A rest that was broken before its end. Its line's `kind` is what it gave: a Short Rest, or with nobody in `people` nothing. */
export interface BrokenRest {
  /** The rest they had begun. */
  kind: RestKind;
  by: BrokenBy;
  who: number[];
  /** Hours rested so far, over every stretch of it, and how often it has been broken. */
  hours: number;
  breaks: number;
}

/** A rest, kept with the dice line it made. */
export interface RestRoll {
  kind: RestKind;
  /** Everyone who rested, by person id. */
  people: number[];
  results: RestResult[];
  /** The minutes that went by with it. Left out on older lines: an hour, or eight. */
  lasted?: number;
  /**
   * It moves the story's clock by this many hours (src/server/db/trackdb.ts), counted from `from`, the story time it
   * began. `told`: the narrator said what hour that was.
   */
  hours?: number;
  from?: string;
  told?: true;
  broken?: BrokenRest;
  /** It went on after having been broken. */
  resumed?: true;
}

/** What a rest did to somebody's Exhaustion. */
export interface Eased {
  from: number;
  to: number;
  stays?: true;
}

/**
 * What the screen sends: which rest, who takes it, and for a Short Rest how many Hit Point Dice each may spend.
 * `keeps`: their Exhaustion comes of hunger or thirst, and the rest takes no level of it off. `hour`: the hour it is in
 * the story as they settle, HH:MM. `broken` and `hours`: what broke it, and after how long.
 * `until`: the hour a night's rest goes on to, where that is later than it has to be.
 */
export interface RestRequest {
  kind: RestKind;
  hour?: string;
  until?: string;
  broken?: BrokenBy;
  hours?: number;
  people: { personId: number; dice?: number; /** How many of each size, for somebody with more than one: {"10": 2, "8": 1}. Left out, the largest go first. */ sizes?: Record<string, number>; keeps?: boolean }[];
}

/** What the play screen knows about one person and a rest. */
export interface RestView {
  personId: number;
  name: string;
  own: boolean;
  /** Empty when they can rest; otherwise why not. */
  why: string;
  /** Why they cannot begin a Long Rest yet, where a Short Rest is open to them. Left out when they can. */
  notLong?: string;
  hp: number;
  max: number;
  /** Their Hit Point Dice, or nothing with none on the sheet. */
  hitDice: { die: number; left: number; of: number; con: number; /** By size, the largest first, where there is more than one. */ kinds?: DiceLeft[] } | null;
  /** The level of Exhaustion a card of theirs carries, which a Long Rest takes one off. Left out with none. */
  exhaustion?: number;
  /** A Short Rest takes a level of Exhaustion off them as well: a Ranger's Tireless. */
  tireless?: true;
}

// ---- a rest the narrator calls for (docs/rulebook.md R176) ------------------------------

export interface RawRestCall {
  rest: true;
  kind: RestKind;
  /** Who rests, as the narrator names them. Empty for everybody in the scene. */
  who: string[];
  /** The hour it is as they settle, "21:30", or empty. */
  hour: string;
  /** The hour they get up at, where a night's rest goes on for longer than it has to. */
  until?: string;
  broken?: BrokenBy;
  /** Hours rested before it was broken. */
  hours?: number;
}

const BREAK_WORDS: Record<BrokenBy, RegExp> = {
  fight: /fight|attack|initiative|combat|ambush|battle/i,
  harm: /harm|damage|hurt|wound|injur/i,
  spell: /spell|cast|magic/i,
  effort: /effort|exert|walk|march|work|travel/i,
};

/** A call for a rest from what its line, or the tool, gave it. */
export function restOf(given: ReadonlyMap<string, string>, who: string[]): RawRestCall | undefined {
  const said = given.get("kind") ?? "";
  const kind: RestKind | undefined = /long|night|sleep/i.test(said) ? "long" : /short|hour|brief/i.test(said) ? "short" : undefined;
  if (!kind) return undefined;
  const clocked = (said: string): string => {
    const at = /^(\d{1,2}):(\d{2})$/.exec(said);
    return at && Number(at[1]) < 24 && Number(at[2]) < 60 ? `${at[1]!.padStart(2, "0")}:${at[2]}` : "";
  };
  const hour = clocked(given.get("hour") ?? "");
  const until = kind === "long" ? clocked(given.get("until") ?? "") : "";
  const broken = BREAKS.find((b) => BREAK_WORDS[b].test(given.get("broken") ?? ""));
  const hours = Number(/\d+(?:\.\d+)?/.exec(given.get("hours") ?? "")?.[0] ?? Number.NaN);
  return { rest: true, kind, who, hour, ...(until ? { until } : {}), ...(broken ? { broken, hours: Number.isNaN(hours) ? 0 : Math.min(24, hours) } : {}) };
}

// ---- how long one takes ----------------------------------------------------------------

/** Hours between the end of one Long Rest and the start of the next. */
export const BETWEEN_LONG = 16;

/** How long a rest takes. `trance`: everybody who takes it is an elf. `gone`: what was rested of it before it was broken, and how often it was. */
export const restHours = (kind: RestKind, trance: boolean, gone?: Pick<BrokenRest, "hours" | "breaks">): number =>
  kind === "short" ? 1 : Math.max(0.5, (trance ? 4 : 8) + (gone ? gone.breaks - gone.hours : 0));

/** "20 minutes", "an hour", "about 3 hours". */
export function restedWords(hours: number): string {
  if (hours < 1) {
    const minutes = Math.round(hours * 60);
    return minutes < 1 ? "hardly any time" : minutes === 1 ? "a minute" : `${minutes} minutes`;
  }
  const whole = Math.round(hours * 2) / 2;
  return whole === 1 ? "an hour" : `${whole} hours`;
}

const BROKEN_WORDS: Record<BrokenBy, string> = { fight: "a fight breaks out", harm: "one of them is hurt", spell: "a spell is cast", effort: "they are up and working for an hour or more" };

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

/** Hit Point Dice of one size: how many there are, and how many are not spent. */
export interface DiceLeft {
  die: number;
  of: number;
  left: number;
}

/**
 * What is left of somebody's Hit Point Dice, by size, read from the same lines. A die is taken as one of the largest left
 * unless the line says its size, which the player chose for a Short Rest.
 */
export function diceLeft(lines: readonly HitDiceLine[], personId: number, has: HitDice): { left: number; /** The one that goes next. */ die: number; kinds: DiceLeft[] } {
  const kinds = diceKinds(has).map((k): DiceLeft => ({ die: k.die, of: k.count, left: k.count }));
  const spend = (size?: number): void => {
    const from = kinds.find((k) => k.die === size && k.left > 0) ?? kinds.find((k) => k.left > 0);
    if (from) from.left -= 1;
  };
  for (const l of lines) {
    if (l.use?.personId === personId) for (let n = 0; n < (l.use.hitDice ?? 0); n += 1) spend();
    if (l.use?.hitDieOf === personId) spend();
    const mine = l.rest?.results.find((r) => r.personId === personId);
    if (!l.rest || !mine) continue;
    if (l.rest.kind === "long") for (const k of kinds) k.left = k.of;
    else mine.dice.forEach((_, i) => spend(mine.sizes?.[i]));
  }
  return { left: kinds.reduce((n, k) => n + k.left, 0), die: kinds.find((k) => k.left > 0)?.die ?? has.die, kinds };
}

/** The sizes of the next dice to be spent, the largest first: as many as are asked for, or of each size so many. */
export function diceOrder(kinds: readonly DiceLeft[], ask: number, sizes?: Readonly<Record<string, number>>): number[] {
  return kinds.flatMap((k) => Array.from({ length: sizes ? Math.min(k.left, sizes[k.die] ?? 0) : k.left }, () => k.die)).slice(0, ask);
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
export function spendHitDice(opts: { hp: number; max: number; die: number; /** The size of each in turn, where they are not all `die`. */ sizes?: readonly number[]; con: number; ask: number; roll: (sides: number) => number }): { dice: number[]; healed: number } {
  const dice: number[] = [];
  let healed = 0;
  while (dice.length < opts.ask && opts.hp + healed < opts.max) {
    const rolled = opts.roll(opts.sizes?.[dice.length] ?? opts.die);
    dice.push(rolled);
    healed += hitDieHeals(rolled, opts.con);
  }
  return { dice, healed };
}

// ---- the line a rest leaves in the story ------------------------------------------------

export const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * How a rest's line begins, as the narrator reads it: who rested and for how
 * long. It carries no word of Hit Point Dice or spell slots; what the rest
 * mended follows it in the same words as any other healing.
 */
export function restHead(rest: Pick<RestRoll, "kind" | "results"> & Partial<RestRoll>, names: readonly string[] = rest.results.map((r) => r.name)): string {
  if (rest.broken) {
    const b = rest.broken;
    const head = `Broken rest. ${listed(names)} had rested for ${restedWords(b.hours)} when ${BROKEN_WORDS[b.by]}, and it ends their ${b.kind === "long" ? "night's rest" : "rest"}.`;
    return rest.results.length > 0 ? `${head} They have had the good of an hour's quiet from it, and no more.` : `${head} It does them no good.`;
  }
  const who = listed(rest.results.map((r) => r.name));
  const verb = rest.results.length === 1 ? "rests" : "rest";
  return rest.kind === "short"
    ? `Short Rest. ${who} ${verb} for an hour, doing nothing strenuous, and nothing breaks it.`
    : rest.resumed
      ? `Long Rest. ${who} ${rest.results.length === 1 ? "settles" : "settle"} again and ${verb} for another ${restedWords(rest.hours ?? 8)}, and this time nothing breaks it.`
      : rest.results.length > 0 && rest.results.every((r) => r.awake)
        ? `Long Rest. ${who} ${verb} for ${rest.hours === 4 ? "four hours" : restedWords(rest.hours ?? 4)} in a waking trance, and nothing breaks it.`
        : `Long Rest. ${who} ${verb} for at least eight hours, most of them asleep, and nothing breaks it.`;
}

/** The numbers of one person's rest, for the player's screen only. */
export function restNumbers(kind: RestKind, r: RestResult): string {
  const parts: string[] = [];
  // What keeps the good of the rest from them keeps all of it: no dice, no slots and nothing of theirs is back.
  if (r.idle) return `${r.name}: No good of it (${r.idle})${r.diceOf > 0 ? `. ${r.diceLeft} of ${r.diceOf} Hit Point Dice left` : ""}.`;
  if (kind === "short") {
    if (r.dice.length > 0) {
      const each = r.dice.map((d) => `${d}${r.con === 0 ? "" : ` ${r.con > 0 ? "+" : "\u2212"} ${Math.abs(r.con)}`}`).join(", ");
      parts.push(`${r.dice.length} Hit Point ${r.dice.length === 1 ? "Die" : "Dice"} (${r.sizes ? listed([...new Set(r.sizes)].map((d) => `d${d}`)) : `d${r.die}`}${r.con === 0 ? "" : signed(r.con)}): ${each}`);
    } else {
      parts.push(r.barred ? `no Hit Point Die spent, since nothing heals them (${r.barred})` : "no Hit Point Die spent");
    }
  }
  if (r.book && r.stood) parts.push(eventNumbers(r.book, r.stood));
  if (r.diceOf > 0) parts.push(kind === "long" ? `all ${r.diceOf} Hit Point Dice are back` : `${r.diceLeft} of ${r.diceOf} Hit Point Dice left`);
  if (r.slots) parts.push(kind === "long" ? "spell slots and the day's spells are back" : "Pact Magic slots are back");
  for (const line of r.back ?? []) parts.push(line);
  if (r.recovered) parts.push(`${r.recovered.name}: ${r.recovered.says.replace(/\.$/, "").replace(/^Back: /, "back ")}`);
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
    ? "An hour of quiet. Each Hit Point Die spent gives back its roll plus their Constitution modifier, at least 1, and the app stops spending as soon as someone is at full Hit Points. Pact Magic slots come back, so does what Arcane Recovery and its like give once a day, and anyone knocked out comes round. The story's clock moves on by the hour."
    : "At least eight hours, six of them asleep; four, when only elves rest. All lost Hit Points and all spent Hit Point Dice come back, Temporary Hit Points end, spell slots and the day's spells come back, nobody is still concentrating on a spell, and one level of Exhaustion comes off whoever has it. The story's clock moves on by as much. The next one can begin 16 hours later.";
}
