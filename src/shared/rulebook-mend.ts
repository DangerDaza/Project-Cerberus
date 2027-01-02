// A roll of one's own that failed, mended the moment it fails (docs/rulebook.md R72).
//
// By the book each of these is chosen when the roll fails, not afterwards:
//
//   Bardic Inspiration: "Once within the next hour when the creature fails a
//   D20 Test, the creature can roll the Bardic Inspiration die and add the
//   number rolled to the d20, potentially turning the failure into a success.
//   A Bardic Inspiration die is expended when it's rolled." "A creature can
//   have only one Bardic Inspiration die at a time."
//   Tactical Mind: "When you fail an ability check, you can expend a use of
//   your Second Wind to push yourself toward success. Rather than regaining
//   Hit Points, you roll 1d10 and add the number rolled to the ability check,
//   potentially turning it into a success. If the check still fails, this use
//   of Second Wind isn't expended."
//   Peerless Skill: "When you make an ability check or attack roll and fail,
//   you can expend one use of Bardic Inspiration; roll the Bardic Inspiration
//   die, and add the number rolled to the d20, potentially turning a failure
//   into a success. On a failure, the Bardic Inspiration isn't expended."
//   Indomitable: "If you fail a saving throw, you can reroll it with a bonus
//   equal to your Fighter level. You must use the new roll".
//   Disciplined Survivor: "whenever you make a saving throw and fail, you can
//   expend 1 Focus Point to reroll it, and you must use the new roll."
//   Seeking Spell: "If you make an attack roll for a spell and miss, you can
//   spend 1 Sorcery Point to reroll the d20, and you must use the new roll."
//   Countercharm: "If you or a creature within 30 feet of you fails a saving
//   throw against an effect that applies the Charmed or Frightened condition,
//   you can take a Reaction to cause the save to be rerolled, and the new roll
//   has Advantage." (docs/rulebook.md R97)
//   Legendary Resistance of a dragon and the like: "If the dragon fails a saving
//   throw, it can choose to succeed instead." (docs/rulebook.md R251)
//   A Sphinx of Wonder's Burst of Ingenuity, set off where "The sphinx or
//   another creature within 30 feet makes an ability check or a saving throw":
//   "The sphinx adds 2 to the roll." (docs/rulebook.md R237)
//
// So the app offers it while the line with the failed roll is the newest thing
// in the story. With it chosen the app takes that line back and makes it again
// from what was asked and the dice it had (rulebook-inspire.ts), with the die
// added to that one roll or its d20 thrown anew. Whatever hung on the roll, a
// hit's damage or what a failed saving throw would have done, comes out as it
// now must, and nothing is left to put right by hand.
//
// Pure: no database, no AI. The server half is src/server/rulebook/mend.ts.

export type TestKind = "attack" | "check" | "save";

/** One attack roll, ability check or saving throw of a line, as its tape keeps it. */
export interface Tested {
  who: number;
  kind: TestKind;
  /** "the attack roll", "the Wisdom saving throw", "the Strength (Athletics) check". */
  what: string;
  /** Where its first d20 stands among the line's dice, and how many d20s it threw. */
  at: number;
  count: number;
  ok: boolean;
  /** How far short of the number it needed it fell. */
  short: number;
  /** A saving throw: the conditions it was made to avoid or to end, by key. Left out of a roll against none. */
  against?: readonly string[];
  /**
   * Nothing would change it. Somebody lets it happen, or chose to succeed (docs/rulebook.md R251), or nothing added would: "If you roll a 1 on the d20 (a "natural 1")
   * for an attack roll, the attack misses regardless of any modifiers or the
   * target's AC" (playing-the-game/d20-tests/attack-rolls/rolling-20-or-1).
   */
  flat?: true;
}

export const MEND_IDS = ["bardic-inspiration", "tactical-mind", "peerless-skill", "indomitable", "disciplined-survivor", "seeking-spell", "countercharm", "burst-of-ingenuity", "legendary-resistance"] as const;
/** One of the book's, or one of a subclass of the world's own, by "own-" and its id (rulebook-subplay.ts). */
export type MendId = (typeof MEND_IDS)[number] | `own-${string}`;

/** One way somebody has now to mend a roll of theirs. */
export interface Mender {
  id: MendId;
  name: string;
  /** The rolls it is for. */
  kinds: readonly TestKind[];
  /** A die is rolled and added: how many sides. */
  die?: number;
  /** How many of them, when it is more than one. */
  dice?: number;
  /** It is for a roll that succeeded, of somebody on the other side, and is taken off it. */
  spoils?: true;
  /** Whose die it is: the Bard who gave it. */
  from?: string;
  /** The d20 is thrown anew, and the new roll stands. */
  anew?: true;
  /** The roll is a success instead, whatever was thrown. */
  makes?: true;
  /** Added besides. */
  plus?: number;
  /** What it takes of what they count. */
  spent?: { id: string; by: number };
  /** It is spent only when the roll succeeds after all. */
  ifMade?: true;
  /** Only for a roll of a spell they cast: a Sorcerer's Seeking Spell. */
  spell?: true;
  /** Whose it is and who pays for it, when that is not the one who rolled. */
  by?: number;
  /** It takes a Reaction of theirs. */
  reaction?: true;
  /** It is one of a stat block's, by the name its uses are counted under (rulebook-retorts.ts). */
  act?: string;
  /** Only for a check with their Proficiency Bonus in it. */
  skilled?: true;
  /** The new roll has Advantage. */
  better?: true;
  /** Only for a saving throw against something that leaves one of these conditions, by key. */
  against?: readonly string[];
  /** How many feet away from whoever gives it the one who rolled may be (docs/rulebook.md R221). */
  feet?: number;
}

/** What a line made again keeps of how it was mended. */
export interface Mended {
  personId: number;
  who: string;
  how: MendId;
  name: string;
  /** Which roll of the line, counted from 0 in the order they are thrown. */
  test: number;
  kind: TestKind;
  what: string;
  /** What was added to the roll, all told. */
  plus: number;
  die?: { sides: number; n: number; /** How many were thrown, when it is more than one. */ count?: number };
  /** It was taken off a roll that had succeeded. */
  spoils?: true;
  from?: string;
  anew?: true;
  spent?: { id: string; by: number };
  /** Who paid for it, when that was not the one who rolled. */
  by?: number;
  /** It took a Reaction. */
  reaction?: true;
  /** It was one of a stat block's, by name. */
  act?: string;
  /** The new roll had Advantage. */
  better?: true;
  /** It is a success by their choice. */
  makes?: true;
  /** Whether the roll succeeded after all. */
  made: boolean;
}

/** What the play screen offers: who, on which line, with what. */
export interface MendOffer {
  messageId: number;
  personId: number;
  name: string;
  how: MendId;
  /** Whose way of mending it is, when it is not the one who rolled. */
  by?: number;
  /** "Add the Bardic Inspiration die (1d6)". */
  label: string;
  /** "Sam Calloway's attack roll missed by 2." */
  words: string;
}

/** What the screen sends to take one up. */
export interface MendRequest {
  messageId: number;
  personId: number;
  how: MendId;
  by?: number;
}

/** What is added without a die is known before it is: where it falls short of what is missing, it is for nothing. */
const enough = (t: Tested, m: Mender): boolean => m.anew === true || m.makes === true || m.spoils === true || m.die !== undefined || t.short <= (m.plus ?? 0);

/** Whether a roll is one this way can still change. */
const fits = (t: Tested, who: number, m: Mender): boolean =>
  t.who === who && t.ok === (m.spoils === true) && enough(t, m) && (t.count > 0 || m.makes === true) && m.kinds.includes(t.kind) && (m.anew === true || (m.makes === true && !t.flat) || (m.spoils ? !t.flat && t.short <= 0 : !t.flat && t.short > 0)) && (!m.against || (t.against ?? []).some((a) => m.against!.includes(a)));

/**
 * The roll of someone's on a line that a way of mending is for, by its place
 * among the line's rolls: of those that failed, the one that fell least short.
 * The rule lets them take any; every other choice has less of a chance.
 */
export function testFor(tests: readonly Tested[], who: number, m: Mender): number {
  let best = -1;
  tests.forEach((t, i) => {
    // Of rolls that succeeded, the one that did so by the least: `short` is then how far over it went, below nothing.
    if (fits(t, who, m) && (best < 0 || (m.spoils ? t.short > tests[best]!.short : t.short < tests[best]!.short))) best = i;
  });
  return best;
}

const bare = (what: string): string => what.replace(/^the /, "");

/** "Sam Calloway's attack roll missed by 2." */
export const failedWords = (name: string, t: Pick<Tested, "kind" | "what" | "short" | "flat"> & { ok?: boolean }): string =>
  t.ok
    ? `${name}'s ${bare(t.what)} ${t.kind === "attack" ? "hit" : "succeeded"}${t.short < 0 ? ` by ${-t.short}` : ""}.`
    : `${name}'s ${bare(t.what)} ${t.kind === "attack" ? "missed" : "failed"}${t.flat || t.short <= 0 ? "" : ` by ${t.short}`}.`;

/** What the button says. */
export function mendLabel(m: Mender): string {
  if (m.id === "bardic-inspiration") return `Add the Bardic Inspiration die (1d${m.die})`;
  if (m.die) return `${m.name}: ${m.spoils ? "take off" : "add"} ${m.dice ?? 1}d${m.die}${m.plus ? ` + ${m.plus}` : ""}${m.by !== undefined && m.from ? `, from ${m.from}` : ""}`;
  if (m.makes) return `${m.name}: succeed instead`;
  if (!m.anew) return `${m.name}: add ${m.plus ?? 0}${m.reaction ? (m.from ? `, ${m.from}'s Reaction` : ", their Reaction") : ""}`;
  // Whose Reaction it takes is said where the new roll has Advantage: a Bard's Countercharm, for themselves or for somebody else.
  const takes = m.better && m.reaction ? (m.by !== undefined && m.from ? `, ${m.from}'s Reaction` : ", their Reaction") : "";
  return `${m.name}: roll it again${m.better ? " with Advantage" : ""}${m.plus ? ` with ${m.plus} more` : ""}${m.spell && m.spent ? `, for ${m.spent.by} Sorcery Point` : ""}${takes}`;
}

/** "Legendary Resistance: Walter fails the Wisdom saving throw, and succeeds instead." */
export const defiesSays = (name: string, who: string, what: string): string => `${name}: ${who} fails ${what}, and succeeds instead.`;

/** What a line says once one of its rolls was mended. */
export function mendWords(m: Mended): string {
  if (m.makes) return defiesSays(m.name, m.who, m.what);
  if (m.anew && m.kind === "attack") return `${m.name}: ${m.who} makes ${m.what} again, and ${m.made ? "it hits after all" : "it misses again"}.`;
  if (m.anew && m.better) return `${m.name}${m.reaction ? (m.from ? ` (${m.from}'s Reaction)` : " (their Reaction)") : ""}: ${m.who} makes ${m.what} again with Advantage, and ${m.made ? "holds after all" : "fails it again"}.`;
  if (m.anew) return `${m.name}: ${m.who} makes ${m.what} again${m.plus ? ` with ${m.plus} more` : ""}, and ${m.made ? "holds after all" : "fails it again"}.`;
  if (m.spoils) return `${m.name}: a ${m.die?.n ?? 0} (${m.die?.count ?? 1}d${m.die?.sides ?? 4}${m.from ? `, from ${m.from}` : ""}) comes off ${m.who}'s ${bare(m.what)}, and ${m.kind === "attack" ? (m.made ? "it still hits" : "it misses after all") : m.made ? "it still succeeds" : "it fails after all"}.`;
  const end = m.kind === "attack" ? (m.made ? "it hits after all" : "it still misses") : m.made ? "it succeeds after all" : "it still fails";
  if (m.act) return `${m.name} (${m.from ? `${m.from}'s` : "their"} Reaction): ${m.plus} more for ${m.who}'s ${bare(m.what)}, and ${end}.`;
  const die = m.die ? `a ${m.die.n} (${m.die.count ?? 1}d${m.die.sides}${m.plus > m.die.n ? ` + ${m.plus - m.die.n}` : ""}${m.from ? `, given by ${m.from}` : ""})` : `${m.plus}`;
  // What is paid only for a success is not paid for a failure. A Bardic Inspiration die that was given is gone either way.
  return `${m.name}: ${m.who} adds ${die} to ${m.what}, and ${end}.${!m.made && !m.spent && !m.reaction && m.how !== "bardic-inspiration" ? " Nothing is spent for it." : ""}`;
}

// ---- a Bardic Inspiration die that is held ---------------------------------------------------

/** A die somebody holds: how many sides, who gave it, and what the story's clock read then. */
export interface DieHeld {
  personId: number;
  who: string;
  sides: number;
  by: number;
  from: string;
  since: string;
}

/** What the line of a Bard's inspiring keeps: who holds the die now. */
export interface Inspires {
  personId: number;
  who: string;
  sides: number;
  since: string;
}

interface DieLine {
  use?: { personId: number; who: string; inspires?: Inspires; /** Whose die it threw. */ dieOf?: number };
  mended?: { personId: number; how: string };
  rest?: unknown;
}

/**
 * The Bardic Inspiration dice held now, read back from the story's lines, with
 * "scene" where a new scene began. One is gone once it is rolled, and after an
 * hour. An hour is over with any rest, since "A Short Rest is a 1-hour period
 * of downtime" (rules-glossary/rules-definitions/short-rest); by the story's
 * clock when it tells the hour (`hours`: how long ago a time on it was, or
 * null when it cannot tell); and when it cannot, with the scene the die was
 * given in.
 */
export function diceHeld(lines: readonly (DieLine | "scene" | null)[], hours: (since: string) => number | null): DieHeld[] {
  let held: (DieHeld & { left: boolean })[] = [];
  for (const l of lines) {
    if (!l) continue;
    if (l === "scene") {
      for (const h of held) h.left = true;
      continue;
    }
    if (l.rest) held = [];
    const rolled = l.mended;
    if (rolled?.how === "bardic-inspiration") held = held.filter((h) => h.personId !== rolled.personId);
    if (l.use?.dieOf !== undefined) held = held.filter((h) => h.personId !== l.use!.dieOf);
    const g = l.use?.inspires;
    if (g) held = [...held.filter((h) => h.personId !== g.personId), { personId: g.personId, who: g.who, sides: g.sides, since: g.since, by: l.use!.personId, from: l.use!.who, left: false }];
  }
  return held
    .filter((h) => {
      const gone = hours(h.since);
      return gone === null ? !h.left : gone <= 1;
    })
    .map(({ left: _left, ...h }) => h);
}

/** A Bard's Bardic Inspiration die by level: "The die becomes a d8 at level 5, a d10 at level 10, and a d12 at level 15." */
export const bardicSides = (level: number): number => (level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6);

/** One class of somebody's, as far as a roll that failed goes. */
interface MendClass {
  key: string | null;
  level: number;
  sub: boolean;
  /** The Metamagic options they have, by id. */
  meta?: readonly string[];
}

/**
 * The ways someone has to mend a roll: a Bardic Inspiration die they hold, and what their class gives at their level
 * while there is something left to pay for it. `sub`: they have the subclass the rule book gives the class.
 */
export function mendersOf(theirs: MendClass | readonly MendClass[] | null, left: Readonly<Record<string, number>>, die: DieHeld | undefined): Mender[] {
  const out: Mender[] = [];
  if (die) out.push({ id: "bardic-inspiration", name: "Bardic Inspiration", kinds: ["attack", "check", "save"], die: die.sides, from: die.from });
  const has = (id: string): boolean => (left[id] ?? 0) >= 1;
  for (const cls of theirs === null ? [] : "key" in theirs ? [theirs] : theirs) {
    if (cls.key === "fighter" && cls.level >= 2 && has("second-wind")) out.push({ id: "tactical-mind", name: "Tactical Mind", kinds: ["check"], die: 10, spent: { id: "second-wind", by: 1 }, ifMade: true });
    if (cls.key === "bard" && cls.sub && cls.level >= 14 && has("bardic-inspiration")) out.push({ id: "peerless-skill", name: "Peerless Skill", kinds: ["check", "attack"], die: bardicSides(cls.level), spent: { id: "bardic-inspiration", by: 1 }, ifMade: true });
    if (cls.key === "fighter" && cls.level >= 9 && has("indomitable")) out.push({ id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: cls.level, spent: { id: "indomitable", by: 1 } });
    if (cls.key === "monk" && cls.level >= 14 && has("focus")) out.push({ id: "disciplined-survivor", name: "Disciplined Survivor", kinds: ["save"], anew: true, spent: { id: "focus", by: 1 } });
    if (cls.key === "sorcerer" && cls.level >= 2 && cls.meta?.includes("seeking-spell") && has("sorcery-points")) out.push({ id: "seeking-spell", name: "Seeking Spell", kinds: ["attack"], anew: true, spent: { id: "sorcery-points", by: 1 }, spell: true });
  }
  return out;
}

/** The level a Bard has Countercharm from. */
export const COUNTERCHARM_LEVEL = 7;
/** "If you or a creature within 30 feet of you fails a saving throw" */
export const COUNTERCHARM_FEET = 30;
/** The conditions Countercharm answers a failed saving throw against. */
export const COUNTERCHARM_AGAINST = ["charmed", "frightened"] as const;

/**
 * A Bard's Countercharm, for their own saving throw or somebody else's: the saving throw is made again with
 * Advantage, for the Bard's Reaction. Null for anyone who has none. Whether they can take a Reaction now is for
 * whoever asks (src/server/rulebook/menders.ts).
 */
export function counterCharm(cls: { key: string | null; level: number } | null): Mender | null {
  if (!cls || cls.key !== "bard" || cls.level < COUNTERCHARM_LEVEL) return null;
  return { id: "countercharm", name: "Countercharm", kinds: ["save"], anew: true, better: true, reaction: true, against: COUNTERCHARM_AGAINST, feet: COUNTERCHARM_FEET };
}

/** "A d6 from Sarah, for one roll of theirs that fails within the hour." */
export const heldWords = (h: Pick<DieHeld, "sides" | "from">): string => `A d${h.sides} from ${h.from}, for one roll of theirs that fails within the hour.`;
