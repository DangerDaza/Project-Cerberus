// What a stat block's Actions hold besides attack rolls: a dragon's breath, a spider's web, a lion's roar, a snake's
// coils (docs/rulebook.md R225). The book prints each the same way: the saving throw it asks for, whom it reaches, what
// a failure brings and what a success does. The words are kept on the sheet, and read here into what the app does.
//
// An action is played only when everything it does to somebody is understood. One with a part the app cannot do is left
// out whole and named in the notes of the sheet, so that nobody thinks the app has seen to it: a cube that engulfs
// people, a song that walks them off a cliff. What only the story can tell of it is kept beside it, as `yours`.

import { DAMAGE_TYPES, type DamageType } from "./rulebook-full.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import type { GivenCondition, Until } from "./rulebook-lasting.ts";
import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";
import { readOver, type Engulfs, type Over, type Sweeps } from "./rulebook-engulf.ts";
import { readTrample } from "./rulebook-trample.ts";
import { risesIn, type Rises } from "./rulebook-remains.ts";
import { readCry } from "./rulebook-cries.ts";
import { readRaise } from "./rulebook-raises.ts";
import { readRetort } from "./rulebook-retorts.ts";
import { isHaul, readRush, rushesOf } from "./rulebook-rushes.ts";
import { readVeil } from "./rulebook-veils.ts";
import { legendUsesIn, legendUsesOf, legendsIn, readLegend } from "./rulebook-legends.ts";
import { readShift } from "./rulebook-forms.ts";
import { readSong } from "./rulebook-song.ts";
import { readTrait } from "./rulebook-traits.ts";
import { ABILITIES, ABILITY_NAME, type CreatureSize } from "./rulebook-play.ts";
import { CREATURE_KINDS } from "./rulebook-kind.ts";
import type { Ability } from "./rulebook.ts";
import type { Swallows } from "./rulebook-swallow.ts";
import type { SpellArea } from "./rulebook-zone.ts";

export type { ActLimit, ActWords } from "./rulebook-actwords.ts";
export const ACTS_MOST = 12;
export const ACT_NAME_MOST = 60;
export const ACT_TEXT_MOST = 1400;

/** Whom it reaches. */
export type ActWho =
  /**
   * Everyone in an area. `foes`: only enemies. `sees`: only whoever can see it. `kinds`: only these. `not`: nobody of
   * these kinds. `fresh`: nobody it is on already. `demons`: a demon succeeds on the saving throw without a roll.
   */
  | { is: "area"; area: SpellArea; most: number | null; foes?: true; sees?: true; kinds?: string[]; not?: string[]; fresh?: true; demons?: true }
  /**
   * One creature. `sees`: one it can see. `kinds`: one of these. `size`: no larger than this. `with`: one that has any of these. `mine`: one
   * that has any of these from it. `willing`: or one that lets it. `down`: one that lives and has 0 Hit Points.
   * `space`: one in its own space, where a map says who is, and otherwise whoever it is hand to hand with.
   * `fails`: these kinds fail the saving throw without a roll.
   */
  | { is: "one"; feet: number; space?: true; sees?: true; kinds?: string[]; size?: CreatureSize; with?: GivenCondition[]; mine?: GivenCondition[]; willing?: true; down?: true; fails?: string[] }
  /** Everyone it has hold of. */
  | { is: "held" }
  /** Everyone in a space it goes into (rulebook-engulf.ts). */
  | Over;

/** A grip it takes: what getting out is rolled against, what rides on it, and what it does to them meanwhile. */
export interface ActGrip {
  escape: number;
  what: GivenCondition[];
  /** They cast no spell with a Verbal component. */
  hushed?: true;
  /** Damage as each of their own turns begins, or as each turn of whoever holds them does. */
  starts?: DamagePart;
  saps?: DamagePart;
  /** Only one at a time. */
  one?: true;
  /** On nobody who is larger than this. */
  size?: CreatureSize;
  /** They are in the space of whoever has them, and go with it (rulebook-engulf.ts). */
  sweeps?: Sweeps;
}

/** What holds somebody until it is destroyed. */
export interface ActWeb {
  ac: number;
  hp: number;
  vulnerable: DamageType[];
  immune: DamageType[];
}

/** An action, read. */
export interface Act {
  /** Its name, without how often it can be used. */
  name: string;
  /** It takes a Bonus Action. */
  bonus?: true;
  limit?: ActLimit;
  ability: Ability;
  dc: number;
  /** It asks for no saving throw, and is done to whoever it is for: `ability` and `dc` say nothing then. */
  sure?: true;
  who: ActWho;
  /** What a failure deals. */
  damage: DamagePart[];
  /** A success takes half of it. */
  half: boolean;
  /** Whoever has this many Hit Points or fewer drops to 0 in place of the damage, or dies, or has this on them. */
  fells?: { hp: number; dies?: true; leaves?: Leaves };
  /** Whoever did it regains this much from a failure. */
  feeds?: DamagePart;
  /** Their Hit Point maximum is lower by the damage they took, or by what they took of one type. `heals`: whoever did it regains as much. `either`: on a success too. */
  drains?: { kind?: DamageType; heals?: true; either?: true };
  /** "Being underwater doesn't grant Resistance to this Fire damage." (docs/rulebook.md R284). */
  scalds?: true;
  /** What a failure leaves on them that ends by itself or by a saving throw. */
  leaves: Leaves[];
  grip?: ActGrip;
  web?: ActWeb;
  /** Whatever they concentrate on ends. */
  breaks?: true;
  /** They fall. `size`: no larger than this, or they do not. */
  prone?: { size?: CreatureSize };
  /** Driven straight away from it, or drawn straight toward it. */
  push?: number;
  pull?: { feet: number; size?: CreatureSize };
  /** A saving throw failed by this much leaves another condition for as long as the first, which damage or a shake ends. */
  deep?: { by: number; what: GivenCondition; upon: GivenCondition };
  /** One thing of metal they wear or wield is the worse for it, and no magic one (docs/rulebook.md R226). */
  rusts?: true;
  /** They are inside whoever did it from then on (rulebook-swallow.ts). */
  swallows?: Swallows;
  /** Or in the middle of it, where hands can get them out (rulebook-engulf.ts). */
  engulfs?: Engulfs;
  /** Whoever did it is in their body from then on, and has it (rulebook-possess.ts). */
  seizes?: true;
  /** A success keeps them from it for a day. */
  immune?: true;
  /** It lasts for as long as whoever does it concentrates on it, and draws them there (rulebook-song.ts). */
  sings?: true;
  /** What whoever did it knows of them from a failure, for the story to tell. */
  learns?: string;
  /** What rises, hours later, out of a Humanoid it kills (rulebook-remains.ts). */
  rises?: Rises;
  /** What of it is for the story to tell. */
  yours: string;
  /** The book's words. */
  text: string;
}

const CONDITION = "Blinded|Charmed|Deafened|Frightened|Grappled|Incapacitated|Invisible|Paralyzed|Petrified|Poisoned|Prone|Restrained|Stunned|Unconscious";
const MANY = `(?:${CONDITION})(?:(?:, and | and |, )(?:${CONDITION}))*`;
const SIZE = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const DICE = "(\\d+)(?: \\((\\d+)d(\\d+)(?: ([+-]) (\\d+))?\\))? (\\w+) damage";
/** "the dragon's", "the swarm's", "the sphinx's". */
const ITS = "the [\\w ]+?'s?";

/** What being inside somebody is, and the two ways out of it, as five of the seven stat blocks that swallow say it. */
const SWALLOWED = `(?:The [\\w ]+? swallows the target, which is no longer Grappled|The target is swallowed(?: by the [\\w ]+?)?, and the Grappled condition ends|If the target is (${SIZE}) or smaller, it is swallowed and no longer Grappled)\\. (?:While swallowed, a|A swallowed) creature has the (${MANY}) conditions?( and can't teleport)?, (?:it )?has Total Cover against attacks and other effects outside the [\\w ]+?, and (?:it )?takes ${DICE}(?: plus ${DICE})? at the start of each of (the [\\w ]+?'s|its) turns\\. If the [\\w ]+? takes (\\d+) damage or more on a single turn from (?:the swallowed creature|a creature inside it), the [\\w ]+? must succeed on a DC (\\d+) Constitution saving throw at the end of that turn or regurgitate (?:the creature, which|all swallowed creatures, each of which) falls in a space within \\d+ feet of the [\\w ]+? (?:and has|with) the Prone condition\\. If the [\\w ]+? dies, (?:a|any) swallowed creature (?:is no longer Restrained|no longer has the Restrained condition) and can escape from the corpse (?:by )?using (\\d+) feet of movement, exiting Prone`;
/** The other two, which ask for no saving throw: a Giant Toad's, and a Giant Frog's. */
const SWALLOWS = new RegExp(
  `^The ([\\w ]+?) swallows an? (${SIZE}) or smaller target it is grappling\\. While swallowed, the target isn't Grappled but has the (${MANY}) conditions?, and it has Total Cover against attacks and other effects outside the \\1\\. (?:In addition, the target takes ${DICE} at the end of each of the \\1's turns\\. The \\1 can have only one target swallowed at a time, and it can't use (\\w+) while it has a swallowed target\\. If|While swallowing the target, the \\1 can't use (\\w+), and if) the \\1 dies, (?:a|the) swallowed (?:creature|target) is no longer Restrained and can escape from the corpse using (\\d+) feet of movement, exiting with the Prone condition\\.(?: At the end of the \\1's next turn, the swallowed target takes ${DICE}\\. If that damage doesn't kill it, the \\1 disgorges it, causing it to exit Prone\\.)?$`,
);

const conditionsIn = (list: string): GivenCondition[] => [...list.matchAll(new RegExp(CONDITION, "g"))].map((m) => m[0].toLowerCase() as GivenCondition);
const sizeIn = (word: string | undefined): { size?: CreatureSize } => (word ? { size: word.toLowerCase() as CreatureSize } : {});
const isType = (word: string): word is DamageType => (DAMAGE_TYPES as readonly string[]).includes(word);
const typesIn = (list: string | undefined): DamageType[] => DAMAGE_TYPES.filter((t) => new RegExp(`\\b${t}\\b`).test(list ?? ""));
/** The damage a match of `DICE` names, from its group `at` on. */
function partAt(m: RegExpExecArray, at: number): DamagePart | undefined {
  const [average, count, sides, sign, plus, kind] = m.slice(at, at + 6);
  if (!kind || !isType(kind)) return undefined;
  return count ? { count: Number(count), sides: Number(sides), plus: Number(plus ?? 0) * (sign === "-" ? -1 : 1), kind } : { count: 0, sides: 0, plus: Number(average), kind };
}

/** A condition that turns the last save has to end, left for good: nothing in the book's words ends it but magic. */
export const FOR_GOOD = 60 * 24 * 365;

/** How far off somebody is at the most whom one of these creatures has hold of. */
const HELD_FEET = 15;
/** "(the behir can have only one creature swallowed at a time)", "(it can have up to four creatures swallowed at a time)". */
const INSIDE = / \((?:it|the [\w ]+?) can have (?:only one creature|up to (two|three|four|six) creatures) swallowed at a time\)$/;
const COUNTS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, six: 6 };

/** Whom the words name, or nothing when they name somebody the app cannot tell apart. */
function whoOf(said: string): ActWho | undefined {
  const s = said.trim();
  // "each creature in a 20-foot Emanation originating from the vrock (demons succeed automatically)".
  if (s.endsWith(" (demons succeed automatically)")) {
    const rest = whoOf(s.replace(/ \(demons succeed automatically\)$/, ""));
    return rest?.is === "area" ? { ...rest, demons: true } : undefined;
  }
  // "one creature within 5 feet the sprite can see (Celestials, Fiends, and Undead automatically fail the save)".
  const lost = / \(([\w, ]+) automatically fail the save\)$/.exec(s);
  if (lost) {
    const rest = whoOf(s.slice(0, lost.index));
    const fails = CREATURE_KINDS.filter((k) => new RegExp(`\\b${k}s?\\b`).test(lost[1]!));
    return rest?.is === "one" && fails.length > 0 ? { ...rest, fails } : undefined;
  }
  // "each creature that isn't an Undead in a 20-foot Emanation originating from the lich".
  const none = /^(each creature) that isn't an? (\w+) (in .+)$/.exec(s);
  if (none) {
    const rest = whoOf(`${none[1]} ${none[3]}`);
    return rest?.is === "area" ? { ...rest, not: [none[2]!] } : undefined;
  }
  let m = /^each (creature|enemy)(?: and each object that isn't being worn or carried)?( that isn't currently affected by this breath)? in an? (.+)$/.exec(s);
  if (m) {
    const more = { ...(m[1] === "enemy" ? { foes: true as const } : {}), ...(m[2] ? { fresh: true as const } : {}) };
    const where = m[3]!;
    let a = /^(\d+)-foot Cone(?: that can see (the [\w ]+?))?(?: and isn't an? (\w+))?$/.exec(where);
    if (a) return { is: "area", area: { shape: "cone", feet: Number(a[1]), self: true }, most: null, ...more, ...(a[2] ? { sees: true as const } : {}), ...(a[3] ? { not: [a[3]] } : {}) };
    a = /^(\d+)-foot-long, (\d+)-foot-wide Line$/.exec(where);
    if (a) return { is: "area", area: { shape: "line", feet: Number(a[1]), wide: Number(a[2]), self: true }, most: null, ...more };
    a = /^(\d+)-foot Emanation originating from the [\w ]+?( that can see the [\w ]+)?$/.exec(where);
    if (a) return { is: "area", area: { shape: "emanation", feet: Number(a[1]), self: true }, most: null, ...more, ...(a[2] ? { sees: true as const } : {}) };
    a = /^(\d+)-foot-radius Sphere centered on a point(?: the [\w ]+? can see)? within (\d+) feet$/.exec(where);
    if (a) return { is: "area", area: { shape: "sphere", feet: Number(a[1]) }, most: Number(a[2]), ...more };
    a = /^(\d+)-foot-radius, \d+-foot-high Cylinder originating from a point(?: the [\w ]+? can see)? within (\d+) feet$/.exec(where);
    if (a) return { is: "area", area: { shape: "cylinder", feet: Number(a[1]) }, most: Number(a[2]), ...more };
    return undefined;
  }
  if (/^each creature Grappled by the [\w ]+$/.test(s)) return { is: "held" };
  // "one Humanoid the ghost can see within 5 feet".
  const kin = /^one (Humanoid) the [\w ]+? can see within (\d+) feet$/.exec(s);
  if (kin) return { is: "one", feet: Number(kin[2]), sees: true, kinds: [kin[1]!] };
  const living = s.startsWith("one living creature");
  m = new RegExp(`^one (?:living )?(?:(${CONDITION}) )?(?:(${SIZE}) or smaller )?creature(.*)$`).exec(s);
  if (!m) return undefined;
  const has = m[1] ? { with: conditionsIn(m[1]) } : {};
  const big = sizeIn(m[2]);
  let rest = m[3]!;
  const one = { is: "one" as const, ...big, ...has };
  // "one living creature the wisp can see within 5 feet that has 0 Hit Points".
  const dying = / that has 0 Hit Points$/.test(rest);
  if (dying) rest = rest.replace(/ that has 0 Hit Points$/, "");
  if (dying !== living) return undefined;
  // "one creature in the swarm's space": whoever it is on top of (docs/rulebook.md R243).
  if (new RegExp(`^ in ${ITS} space$`).test(rest)) return { ...one, feet: 5, space: true };
  let sees = false;
  rest = rest.replace(/ (?:that )?the [\w ]+? can see/, () => ((sees = true), ""));
  const feet = / within (\d+) feet/.exec(rest);
  rest = rest.replace(/ within \d+ feet/, "").trim();
  const base = { ...one, ...(sees ? { sees: true as const } : {}), ...(dying ? { down: true as const } : {}) };
  if (rest === "") return feet ? { ...base, feet: Number(feet[1]) } : undefined;
  let a = new RegExp(`^(?:that is )?(${CONDITION})(?: or (${CONDITION}))? by the [\\w ]+$`).exec(rest);
  // Whoever it has hold of is beside it, as far as its own hold goes.
  if (a) return { ...base, feet: feet ? Number(feet[1]) : HELD_FEET, mine: conditionsIn(`${a[1]} ${a[2] ?? ""}`) };
  a = new RegExp(`^that has the (${CONDITION}) condition$`).exec(rest);
  if (a && feet) return { ...base, feet: Number(feet[1]), with: conditionsIn(a[1]!) };
  a = new RegExp(`^that is willing or that has the (.+) condition$`).exec(rest);
  if (a && feet) return { ...base, feet: Number(feet[1]), willing: true, with: conditionsIn(a[1]!) };
  return undefined;
}

type Read = Omit<Act, "name" | "limit" | "ability" | "dc" | "sure" | "who" | "text" | "half" | "immune" | "yours">;

const AGAIN = "repeats the save at the end of each of its turns, ending the effect on itself on a success(?:\\. After 1 minute, it succeeds automatically)?";
const WAKES = "if (?:the target|it) takes damage or a creature within 5 feet of it takes an action to wake it";

/** What a Second Failure brings in place of the first. */
function secondOf(said: string): Leaves[] | undefined {
  let m = new RegExp(`^The target has the (${CONDITION}) condition for (\\d+) minutes?\\. This effect ends for the target ${WAKES}\\.$`).exec(said);
  if (m) return [{ what: conditionsIn(m[1]!)[0]!, ...(m[2] === "1" ? { until: "minute" as const } : { until: "fight" as const, minutes: Number(m[2]) }), hurt: true, shakes: true }];
  m = new RegExp(`^The target has the (${CONDITION}) condition, and it ${AGAIN}\\.$`).exec(said);
  if (m) return [{ what: conditionsIn(m[1]!)[0]!, until: "minute", again: true }];
  m = new RegExp(`^The target has the (${CONDITION}) condition instead of the (?:${CONDITION}) condition\\.$`).exec(said);
  if (m) return [{ what: conditionsIn(m[1]!)[0]!, until: "fight", minutes: FOR_GOOD }];
  return undefined;
}

type Step = [RegExp, (m: RegExpExecArray, now: Read) => boolean | void];
const step = (source: string, does: Step[1]): Step => [new RegExp(`^${source}(?=[.,;]|$| and )`, "i"), does];
const T = "(?:the target|the creature|it)";

const STEPS: readonly Step[] = [
  // An Incubus's Nightmare: sleep for whoever is nearly spent, and damage for everybody else.
  step(`If ${T} has (\\d+) Hit Points or fewer, it has the (${CONDITION}) condition for 1 hour, until it takes damage, or until a creature within 5 feet of it takes an action to wake it\\. Otherwise, the target takes ${DICE}`, (m, now) => {
    now.fells = { hp: Number(m[1]), leaves: { what: conditionsIn(m[2]!)[0]!, until: "fight", minutes: 60, hurt: true, shakes: true } };
    return dealt(now, [partAt(m, 3)]);
  }),
  // A Ghost's Possession, every sentence of it: what ends it is in rulebook-possess.ts.
  step(`The target is possessed by (the [\\w ]+?); \\1 disappears, and the target has the Incapacitated condition and loses control of its body\\. \\1 now controls the body, but the target retains awareness\\. \\1 can't be targeted by any attack, spell, or other effect, except ones that specifically target Undead\\. \\1's game statistics are the same, except it uses the possessed target's Speed, as well as the target's Strength, Dexterity, and Constitution modifiers\\. The possession lasts until the body drops to 0 Hit Points or \\1 leaves as a Bonus Action\\. When the possession ends, \\1 appears in an unoccupied space within 5 feet of the target, and the target is immune to this [\\w ]+?'s Possession for 24 hours`, (_, now) => void (now.seizes = true)),
  // An Aboleth's Mucus Cloud (rulebook-curses.ts; docs/rulebook.md R287).
  step(`The target is cursed\\. Until the curse ends, the target's skin becomes slimy, the target can breathe air and water, and it can't regain Hit Points unless it is underwater\\. While the cursed creature is outside a body of water, the creature takes \\d+ \\((\\d+)d(\\d+)\\) Acid damage at the end of every 10 minutes unless moisture is applied to its skin before those minutes have passed`, (m, now) =>
    void now.leaves.push({ what: "accursed", until: "fight", lasts: true, curse: { dries: { count: Number(m[1]), sides: Number(m[2]) } } })),
  // A Will-o'-Wisp's Consume Life.
  step(`The target dies, and the [\\w'-]+ regains (\\d+) \\((\\d+)d(\\d+)\\) Hit Points`, (m, now) => {
    now.fells = { hp: 0, dies: true };
    now.feeds = { count: Number(m[2]), sides: Number(m[3]), plus: 0, kind: "" };
  }),
  step(`If ${T} has (\\d+) Hit Points or fewer, it (drops to 0 Hit Points|dies)\\. (?:Otherwise, the target|It otherwise) takes ${DICE}(?: plus ${DICE})?`, (m, now) => {
    now.fells = { hp: Number(m[1]), ...(m[2] === "dies" ? { dies: true as const } : {}) };
    return dealt(now, [partAt(m, 3), ...(m[14] ? [partAt(m, 9)] : [])]);
  }),
  step(`${DICE}(?: plus ${DICE})?`, (m, now) => dealt(now, [partAt(m, 1), ...(m[12] ? [partAt(m, 7)] : [])])),
  // Steam: "the target's Speed decreases by 10 feet until the end of the mephit's next turn".
  step(`the target's Speed decreases by (\\d+) feet until the end of ${ITS} next turn`, (m, now) => void now.leaves.push({ what: "speed", until: "end", amount: -Number(m[1]) })),
  step(`The target can't take Reactions; its Speed is halved; and it can take either an action or a Bonus Action on its turn, not both\\. This effect lasts until the end of its next turn`, (_, now) => void now.leaves.push({ what: "no-reaction", until: "their-end" }, { what: "speed", until: "their-end", amount: "half" }, { what: "either", until: "their-end" })),
  // What Legendary Actions leave until somebody's next turn is over (docs/rulebook.md R252).
  step(`the target's Speed is (halved|0) until the end of (?:its|the target's) next turn`, (m, now) => void now.leaves.push({ what: "speed", until: "their-end", amount: m[1] === "0" ? "all" : "half" })),
  step(`the target has Disadvantage on saving throws to maintain Concentration until the end of its next turn`, (_, now) => void now.leaves.push({ what: "unsettled", until: "their-end" })),
  step(`the target takes a -(\\d+) penalty to AC until the end of its next turn`, (m, now) => void now.leaves.push({ what: "ac", until: "their-end", amount: -Number(m[1]) })),
  step(`Until the end of its next turn, the target rolls 1d(\\d+) whenever it makes an ability check or attack roll and subtracts the number rolled from the D20 Test`, (m, now) => void now.leaves.push({ what: "muddled", until: "their-end", dice: { count: 1, sides: Number(m[1]) }, word: "checks" })),
  step(`the target has the Incapacitated condition and is transported to a harmless demiplane until the start of ${ITS} next turn, at which point it reappears in an unoccupied space of ${ITS} choice within \\d+ feet of the [\\w ]+?`, (_, now) => void now.leaves.push({ what: "gone", until: "start" }, { what: "incapacitated", until: "start" })),
  step(`The target gains 1 Exhaustion level`, (_, now) => void now.leaves.push({ what: "aged", until: "fight", amount: 1, rest: true })),
  // A Nalfeshnee's Horror Nimbus (docs/rulebook.md R281).
  step(`${T} has the (${MANY}) conditions? for 1 minute, until it takes damage, or until it ends its turn with (?:the [\\w ]+?) out of line of sight`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "minute" as const, hurt: true as const, hides: true as const })))),
  // A Sprite's Heart Sight.
  step(`The [\\w ]+? knows the target's ([\\w ]+)`, (m, now) => void (now.learns = m[1]!)),
  step(`${T} has the (${MANY}) conditions? for 1 minute`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "minute" as const })))),
  // While they have something: what else goes with it, for exactly as long.
  step(`While (${CONDITION}), ${T} (?:also )?has Disadvantage on ability checks and attack rolls`, (m, now) => rides(now, m[1]!, [{ what: "scorched" }])),
  step(`While (${CONDITION}), ${T} can take either an action or a Bonus Action on its turn, not both, and it can't take Reactions`, (m, now) => rides(now, m[1]!, [{ what: "either" }, { what: "no-reaction" }])),
  step(`While (${CONDITION}), ${T} (?:also )?has the (${MANY}) conditions?`, (m, now) => rides(now, m[1]!, conditionsIn(m[2]!).map((what) => ({ what })))),
  step(`While (${CONDITION}), ${T} takes ${DICE} at the start of each of its turns`, (m, now) => {
    const on = now.leaves.find((l) => l.what === m[1]!.toLowerCase());
    const part = partAt(m, 2);
    if (!on || !part || part.count === 0) return false;
    on.starts = { count: part.count, sides: part.sides, kind: part.kind };
  }),
  step(`${T} has the (${MANY}) conditions? until the (start|end) of (${ITS}|its) next turn(, at which point it repeats the save|, when it repeats the save|, at which point the chain disappears)?`, (m, now) => {
    const until = (m[3] === "its" ? (m[2] === "start" ? "their-start" : "their-end") : m[2]) as Until;
    for (const what of conditionsIn(m[1]!)) now.leaves.push({ what, until, ...(/repeats/.test(m[4] ?? "") ? { again: true as const } : {}) });
  }),
  // At the start of whose turn it comes, as a Chain Devil's Unnerving Gaze does.
  step(`${T} has the (${MANY}) conditions? until the end of its turn`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "turn" as const })))),
  step(`${T} has the (${MANY}) conditions? for 1 hour`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "fight" as const, minutes: 60 })))),
  step(`${T} is cursed for 1 hour\\. Until the curse ends, the target has the (${MANY}) conditions?`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "fight" as const, minutes: 60, cursed: true as const })))),
  // A Horned Devil's Infernal Tail (docs/rulebook.md R262).
  step(`(?:and )?the target receives an infernal wound if it doesn't have one\\. While wounded, the target loses \\d+ \\((\\d+)d(\\d+)\\) Hit Points at the start of each of its turns\\. The wound closes after 1 minute, after a spell restores Hit Points to the target, or after the target or a creature within 5 feet of it takes an action to stanch the wound, doing so by succeeding on a DC (\\d+) Wisdom \\(Medicine\\) check`, (m, now) => void now.leaves.push({ what: "bleeding", until: "minute", starts: { count: Number(m[1]), sides: Number(m[2]), kind: "" }, stanch: Number(m[3]) })),
  step(`${T} has the (${MANY}) conditions? and repeats the save at the end of its next turn if it is still (?:${CONDITION}), ending the effect on itself on a success`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "their-end" as const, again: true as const })))),
  step(`${T} has the (${MANY}) conditions?(?: and ${AGAIN}|\\. At the end of each of its turns, the target repeats the save, ending the effect on itself on a success\\. After 1 minute, it succeeds automatically)`, (m, now) => void now.leaves.push(...conditionsIn(m[1]!).map((what) => ({ what, until: "minute" as const, again: true as const })))),
  step(`The target has Disadvantage on Strength-based D20 Tests and subtracts \\d+ \\((\\d+)d(\\d+)\\) from its damage rolls\\. It ${AGAIN}`, (m, now) => void now.leaves.push({ what: "enfeebled", until: "minute", again: true, dice: { count: Number(m[1]), sides: Number(m[2]) } })),
  step(`${T} has the Restrained condition until the web is destroyed \\(AC (\\d+); HP (\\d+); Vulnerability to ([\\w, ]+?) damage; Immunity to ([\\w, ]+?) damage\\)`, (m, now) => void (now.web = { ac: Number(m[1]), hp: Number(m[2]), vulnerable: typesIn(m[3]), immune: typesIn(m[4]) })),
  step(`(?:${T}|the target is pulled into ${ITS} space and) has the Grappled condition \\(escape DC (\\d+)\\)(, and it has the Restrained condition until the grapple ends)?`, (m, now) => void (now.grip = { escape: Number(m[1]), what: m[2] ? ["restrained"] : [], ...(/^the target is pulled into/i.test(m[0]) ? { sweeps: { light: true as const } } : {}) })),
  step(`Until the grapple ends, the target has the (${MANY}) conditions?, and it takes ${DICE} at the start of each of its turns`, (m, now) => {
    const starts = partAt(m, 2);
    if (!now.grip || !starts) return false;
    now.grip = { ...now.grip, what: conditionsIn(m[1]!), starts };
  }),
  step(`Until the grapple ends, the target can't cast spells with a Verbal component and takes ${DICE} at the start of each of ${ITS} turns`, (m, now) => {
    const saps = partAt(m, 1);
    if (!now.grip || !saps) return false;
    now.grip = { ...now.grip, hushed: true, saps };
  }),
  step(`The [\\w ]+ can have only one creature Grappled by this action at a time`, (_, now) => {
    if (!now.grip) return false;
    now.grip.one = true;
  }),
  step(`If the target is an? (${SIZE}) or smaller creature, it has the Prone condition`, (m, now) => void (now.prone = sizeIn(m[1]))),
  step(`${T}?\\s*has the Prone condition`, (_, now) => void (now.prone = {})),
  step(`${T} is pushed up to (\\d+) feet straight away from the [\\w ]+?`, (m, now) => void (now.push = Number(m[1]))),
  step(`If the target is (${SIZE}) or smaller, the [\\w ]+? moves the target up to (\\d+) feet straight toward itself`, (m, now) => void (now.pull = { feet: Number(m[2]), ...sizeIn(m[1]) })),
  step(SWALLOWED, (m, now) => {
    const hurts = [partAt(m, 4), ...(m[15] ? [partAt(m, 10)] : [])];
    if (hurts.some((p) => !p)) return false;
    now.swallows = { ...sizeIn(m[1]), most: 1, what: conditionsIn(m[2]!), hurts: hurts as DamagePart[], when: m[16] === "its" ? "theirs" : "begins", spits: { damage: Number(m[17]), dc: Number(m[18]) }, out: Number(m[19]), ...(m[3] ? { stays: true as const } : {}) };
  }),
  step(`the target's Hit Point maximum decreases by an amount equal to the (?:(\\w+) )?damage taken(, and the [\\w ]+ regains Hit Points equal to that amount)?`, (m, now) => {
    if (m[1] && !isType(m[1])) return false;
    now.drains = { ...(m[1] ? { kind: m[1] as DamageType } : {}), ...(m[2] ? { heals: true as const } : {}) };
  }),
];

/** A Rust Monster's Antennae are aimed at a thing, and the saving throw is made by whoever has it: read as the others are, for that one. */
const AT_METAL = /^The [\w ]+ targets one nonmagical metal object\u2014armor or a weapon\u2014worn or carried by a creature within (\d+) feet of itself\. (\w+ Saving Throw: DC \d+), the creature with the object\. Failure: The object takes a -1 penalty to the AC it offers \(armor\) or to its attack rolls \(weapon\)\. Armor is destroyed if the penalty reduces its AC to 10, and a weapon is destroyed if its penalty reaches -5\. The penalty can be removed by casting the Mending spell on the armor or weapon\.$/;

function dealt(now: Read, parts: (DamagePart | undefined)[]): boolean {
  if (parts.some((p) => !p)) return false;
  now.damage.push(...(parts as DamagePart[]));
  return true;
}
/** What lasts as long as a condition the same action gives, and goes when that goes. */
function rides(now: Read, on: string, what: Pick<Leaves, "what">[]): boolean {
  const first = now.leaves.find((l) => l.what === on.toLowerCase());
  if (!first) return false;
  now.leaves.push(...what.map((w) => ({ ...w, until: first.until, ...(first.minutes !== undefined ? { minutes: first.minutes } : {}), with: first.what, upon: first.what as GivenCondition })));
  return true;
}

/** Sentences that ask nothing of the app: what it does anyway, or what the story tells. */
const TOLD: readonly RegExp[] = [/^A Humanoid slain by this attack rises \d+ hours later /, /^The [\w ]+ can have no more than \w+ \w+ under its control at a time$/, /^When the [\w ]+ moves, the Grappled target moves with it, costing it no extra movement$/];
/** A Basilisk that meets its own gaze: whether there is a mirror in the way is the story's to say. */
const REFLECTION = /\. (If the [\w ]+ sees its reflection in the Cone, the [\w ]+ must make this save)$/;
const YOURS: readonly RegExp[] = [/^Emptying a flask of Holy Water on the target ends the effect early$/, /^A Humanoid reduced to 0 Hit Points by this damage and then buried /, /^While the target has any Exhaustion levels, it appears \d+d\d+ years older$/];

/** What a failure brings, or nothing when a part of it is not understood. */
function failOf(said: string): { read: Read; yours: string[] } | undefined {
  const read: Read = { damage: [], leaves: [] };
  const yours: string[] = [];
  let left = said.trim();
  while (left !== "") {
    left = left.replace(/^\s*(?:[.,;]\s*)?(?:and\s+)?/i, "");
    if (left === "") break;
    const sentence = /^.*?\.(?=\s|$)/.exec(left)?.[0] ?? left;
    const bare = sentence.replace(/\.$/, "");
    if (TOLD.some((r) => r.test(bare)) || YOURS.some((r) => r.test(bare))) {
      if (!TOLD.some((r) => r.test(bare))) yours.push(sentence);
      left = left.slice(sentence.length).trim();
      continue;
    }
    const found = STEPS.flatMap(([at, does]) => {
      const m = at.exec(left);
      return m ? [{ m, does }] : [];
    });
    // Of two that fit, the one that says more: "has the Prone condition" is part of longer sentences.
    const best = found.sort((a, b) => b.m[0].length - a.m[0].length)[0];
    if (!best || best.m[0] === "" || best.does(best.m, read) === false) return undefined;
    left = left.slice(best.m[0].length);
  }
  return { read, yours };
}

const LABEL = /(First Failure|Second Failure|Failure by 5 or More|Failure or Success|Failure|Success): /g;

/** An action of a stat block, or nothing when the app cannot play all of it. */
export function readAct(act: ActWords): Act | undefined {
  const text = words(act.text);
  const metal = AT_METAL.exec(text);
  if (metal) {
    const ability = ABILITIES.find((a) => metal[2]!.startsWith(ABILITY_NAME[a]));
    return ability && { ...limitOf(act.name), ability, dc: Number(/\d+$/.exec(metal[2]!)![0]), who: { is: "one", feet: Number(metal[1]) }, damage: [], leaves: [], rusts: true, half: false, yours: "", text };
  }
  const swallow = SWALLOWS.exec(text);
  if (swallow) {
    const toad = partAt(swallow, 4);
    const frog = partAt(swallow, 13);
    const hurts = toad ?? frog;
    if (!hurts) return undefined;
    return {
      ...limitOf(act.name),
      ...(act.bonus ? { bonus: true as const } : {}),
      ability: "str",
      dc: 0,
      sure: true,
      who: { is: "one", feet: HELD_FEET, ...sizeIn(swallow[2]), mine: ["grappled"] },
      damage: [],
      leaves: [],
      half: false,
      swallows: { most: 1, what: conditionsIn(swallow[3]!), hurts: [hurts], when: toad ? "ends" : "once", out: Number(swallow[12]), bars: swallow[10] ?? swallow[11]! },
      yours: "",
      text,
    };
  }
  const over = readOver(text) ?? readTrample(text);
  if (over) return { ...limitOf(act.name), ...(act.bonus ? { bonus: true as const } : {}), half: true, ...over, leaves: [], yours: "", text };
  const song = readSong(text);
  if (song) return { ...limitOf(act.name), ...(act.bonus ? { bonus: true as const } : {}), ...song, damage: [], half: false, yours: "", text };
  const head = new RegExp(`^(?:The devil conjures a fiery chain to bind a creature\\. |The ape hurls a boulder at a point it can see within (\\d+) feet\\. )?(${ABILITIES.map((a) => ABILITY_NAME[a]).join("|")}) Saving Throw: DC (\\d+), (.+?)\\. (?=(?:First )?Failure: )`).exec(text);
  if (!head) return undefined;
  const ability = ABILITIES.find((a) => ABILITY_NAME[a] === head[2])!;
  const mirror = REFLECTION.exec(head[4]!)?.[1];
  if (mirror) head[4] = head[4]!.replace(REFLECTION, "");
  // How many of them it has room for is no part of whom it is for.
  const room = INSIDE.exec(head[4]!);
  if (room) head[4] = head[4]!.replace(INSIDE, "");
  const who = whoOf(head[1] ? head[4]!.replace(/centered on that point$/, `centered on a point within ${head[1]} feet`) : head[4]!);
  if (!who) return undefined;
  // Each label with what stands behind it.
  const after = text.slice(head[0].length);
  const marks = [...after.matchAll(LABEL)];
  const said = new Map(marks.map((m, i) => [m[1]!, after.slice(m.index + m[0].length, marks[i + 1]?.index).trim()]));
  const fail = failOf(said.get("Failure") ?? said.get("First Failure") ?? "");
  if (!fail || said.size !== marks.length) return undefined;
  const { read, yours } = fail;
  if ((read.swallows !== undefined) !== (room !== null)) return undefined;
  if (read.swallows && room) read.swallows.most = COUNTS[room[1] ?? ""] ?? 1;
  const second = said.get("Second Failure");
  if (second !== undefined) {
    const then = secondOf(second);
    const on = read.leaves.filter((l) => l.again);
    if (!then || on.length !== 1) return undefined;
    on[0]!.then = then;
  } else if (read.leaves.some((l) => l.again && l.until === "their-end")) return undefined;
  const deep = said.get("Failure by 5 or More");
  if (deep !== undefined) {
    const m = new RegExp(`^While (${CONDITION}), the target also has the (${CONDITION}) condition, which ends early ${WAKES}\\.$`).exec(deep);
    if (!m) return undefined;
    read.deep = { by: 5, what: conditionsIn(m[2]!)[0]!, upon: conditionsIn(m[1]!)[0]! };
  }
  const either = said.get("Failure or Success");
  if (either !== undefined) {
    const drains = failOf(either)?.read.drains;
    if (drains) read.drains = { ...drains, either: true };
    else if (/^Being underwater doesn[\u2019']t grant Resistance to this Fire damage\.?$/.test(either)) read.scalds = true;
    else yours.push(either);
  }
  const success = said.get("Success") ?? "";
  const half = /^Half damage(?: only)?\.$/.test(success);
  const immune = /^The target is immune to this [\w ]+?'s? .+ for (?:the next )?24 hours\.$/.test(success);
  if (success !== "" && !half && !immune && success !== "The chain disappears.") return undefined;
  if (half && read.damage.length === 0) return undefined;
  if (mirror) yours.push(`${mirror}.`);
  return { ...limitOf(act.name), ...(act.bonus ? { bonus: true as const } : {}), ability, dc: Number(head[3]), who, ...read, ...(risesIn(text) ? { rises: risesIn(text)! } : {}), half, ...(immune ? { immune: true as const } : {}), yours: yours.join(" "), text };
}

/**
 * What a stat block's Actions and Bonus Actions hold besides attack rolls. `acts`: those the app plays, as a sheet keeps them. `unplayed`:
 * the names of those that ask for a saving throw and do something the app cannot do.
 */
export function actsFromStatBlock(block: { sections: readonly { title: string; intro?: string; entries: readonly { name: string; text: string }[] }[] }): { acts: ActWords[]; unplayed: string[] } {
  const acts: ActWords[] = [];
  const unplayed: string[] = [];
  for (const section of block.sections) {
    // A Trait that does something by itself (rulebook-traits.ts).
    if (section.title === "Traits") {
      for (const entry of section.entries) {
        const act: ActWords = { name: words(entry.name).slice(0, ACT_NAME_MOST), text: words(entry.text).slice(0, ACT_TEXT_MOST), trait: true };
        if (readTrait(act) && acts.length < ACTS_MOST) acts.push(act);
      }
    }
    // A Reaction that turns a blow aside (rulebook-retorts.ts).
    if (section.title === "Reactions") {
      for (const entry of section.entries) {
        const act: ActWords = { name: words(entry.name).slice(0, ACT_NAME_MOST), text: words(entry.text).slice(0, ACT_TEXT_MOST), reaction: true };
        if (readRetort(act) && acts.length < ACTS_MOST) acts.push(act);
      }
    }
    // What it does right after somebody else's turn, and how often (rulebook-legends.ts).
    if (section.title === "Legendary Actions") {
      const uses = legendUsesIn(section.intro);
      const all = section.entries.map((entry): ActWords => ({ name: words(entry.name).slice(0, ACT_NAME_MOST), text: words(entry.text).slice(0, ACT_TEXT_MOST), legend: true }));
      // One that uses an action of theirs is played where that one is.
      const has = (name: string): boolean => acts.some((a) => limitOf(a.name).name === name);
      const played = uses ? all.filter((a) => ((l) => l && (!l.uses || has(l.uses.act)))(readLegend(a, readAct))) : [];
      if (uses && played.length > 0 && acts.length + played.length < ACTS_MOST) acts.push(uses, ...played);
      unplayed.push(...all.filter((a) => !acts.includes(a)).map((a) => a.name));
    }
    if (section.title !== "Actions" && section.title !== "Bonus Actions") continue;
    for (const entry of section.entries) {
      const act = { name: words(entry.name).slice(0, ACT_NAME_MOST), text: words(entry.text).slice(0, ACT_TEXT_MOST), ...(section.title === "Bonus Actions" ? { bonus: true as const } : {}) };
      // A Bonus Action that moves somebody asks for no saving throw (rulebook-rushes.ts).
      if (readRush(act) && acts.length < ACTS_MOST) acts.push(act);
      // And neither does a change of shape (rulebook-forms.ts).
      if (readShift(act) && acts.length < ACTS_MOST) acts.push(act);
      // And what it puts about itself asks for none either (rulebook-veils.ts).
      if ((readVeil(act) || readRaise(act) || readCry(act)) && acts.length < ACTS_MOST) acts.push(act);
      // And what swallows somebody it has hold of may ask for none (rulebook-swallow.ts).
      if (/Attack Roll:/.test(entry.text) || (!/Saving Throw:/.test(entry.text) && !readAct(act)?.sure)) continue;
      if (readAct(act) && acts.length < ACTS_MOST) acts.push(act);
      else unplayed.push(limitOf(entry.name).name);
    }
  }
  return { acts, unplayed };
}

/** What a Sprite's Heart Sight finds out: what it is, is the story's to say. */
export const learnsSays = (who: string, whom: string, what: string): string => `${who} knows ${whom}'s ${what}, and the story says what they are.`;

/** How such an action is named where a class's features are: the id of the button and of the line it makes. */
export const ACT_ID = "act/";

/** The actions a sheet sends, or why it cannot be read. What the app does not play is left out. */
export function readActs(raw: unknown): ActWords[] {
  return (Array.isArray(raw) ? raw : [])
    .flatMap((a: unknown): ActWords[] => {
      const r = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      return typeof r.name === "string" && typeof r.text === "string" ? [{ name: words(r.name).slice(0, ACT_NAME_MOST), text: words(r.text).slice(0, ACT_TEXT_MOST), ...(r.bonus === true ? { bonus: true as const } : r.reaction === true ? { reaction: true as const } : r.trait === true ? { trait: true as const } : r.legend === true ? { legend: true as const } : {}) }] : [];
    })
    .filter((a) => a.name !== "" && (a.trait ? readTrait(a) : a.legend ? (legendUsesOf(a.name) ?? readLegend(a, readAct)) : (readAct(a) ?? readRush(a) ?? readShift(a) ?? readVeil(a) ?? readCry(a) ?? readRaise(a) ?? readRetort(a))) !== undefined)
    .slice(0, ACTS_MOST);
}

const known = new Map<string, Act | undefined>();
const legends = new Map<string, ReturnType<typeof legendsIn>>();
/** Their Legendary Actions (rulebook-legends.ts), or nothing for whoever has none. */
export const legendsOf = (sheet: { acts?: readonly ActWords[] }): ReturnType<typeof legendsIn> => {
  const mine = (sheet.acts ?? []).filter((a) => a.legend);
  if (mine.length === 0) return undefined;
  const key = mine.map((a) => `${a.name}/${a.text}`).join("\n");
  if (!legends.has(key)) legends.set(key, legendsIn(mine, readAct));
  return legends.get(key);
};

/** Actions of theirs by a name, and what one of their Legendary Actions of that name asks of somebody by itself. */
export const actsNamed = (sheet: { acts?: readonly ActWords[] }, name: string | undefined): Act[] => [...actsOf(sheet), ...(legendsOf(sheet)?.all ?? []).flatMap((l) => l.act ?? [])].filter((a) => a.name === name);

/** What a Multiattack of theirs can "use": those actions, and a Reel that draws in everybody they hold (docs/rulebook.md R273). */
export const usesOf = (sheet: { acts?: readonly ActWords[] }): { name: string; bonus?: true }[] => [...actsOf(sheet), ...rushesOf(sheet).filter(isHaul).map(({ name }) => ({ name }))];

/** The actions of a sheet that the app plays. Read once for each, since a fight asks often. */
export function actsOf(sheet: { acts?: readonly ActWords[] }): Act[] {
  return (sheet.acts ?? []).flatMap((a) => {
    if (a.trait || a.legend) return [];
    const key = `${a.bonus ? "bonus/" : ""}${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readAct(a));
    return known.get(key) ?? [];
  });
}
