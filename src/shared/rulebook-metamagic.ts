// A Sorcerer's Metamagic, applied by the app at the casting (docs/rulebook.md R74).
//
// By the book (classes/sorcerer/sorcerer-class-features/level-2-metamagic): "You
// use the chosen options to temporarily modify spells you cast. To use an
// option, you must spend the number of Sorcery Points that it costs. You can
// use only one Metamagic option on a spell when you cast it unless otherwise
// noted in one of those options."
//
// Each option is asked for with the casting, and the app does what its words
// say: which spells it is for, what it costs, and what it changes about the
// roll. Two are different. Empowered Spell is used "when you roll damage", so
// it is asked for with the casting and spent only when a die came out low
// enough to roll again. Seeking Spell is used when an attack roll for a spell
// misses, so it is offered at that moment like any other way of mending a roll
// (src/shared/rulebook-mend.ts).
//
// Pure: no database, no AI.

import type { DamageRolled } from "./rulebook-attack.ts";
import { METAMAGIC, classKeyOf, metamagicOf, type ClassState } from "./rulebook-classes.ts";

export const META_IDS = [
  "careful-spell",
  "distant-spell",
  "empowered-spell",
  "extended-spell",
  "heightened-spell",
  "quickened-spell",
  "seeking-spell",
  "subtle-spell",
  "transmuted-spell",
  "twinned-spell",
] as const;
export type MetaId = (typeof META_IDS)[number];

/** Transmuted Spell: "Acid, Cold, Fire, Lightning, Poison, Thunder." */
export const TRANSMUTE_TYPES = ["Acid", "Cold", "Fire", "Lightning", "Poison", "Thunder"] as const;

/** "You can use Empowered Spell even if you've already used a different Metamagic option during the casting of the spell", and the same of Seeking Spell. */
export const META_BESIDES: readonly string[] = ["empowered-spell", "seeking-spell"];

/** The Sorcerer level Metamagic comes at, and the one from which two options change one spell while Innate Sorcery is on. */
export const META_FROM = 2;
export const META_TWO_FROM = 7;
/** Arcane Apotheosis: "you can use one Metamagic option on each of your turns without spending Sorcery Points on it." */
export const META_FREE_FROM = 20;

const isMeta = (id: string): id is MetaId => (META_IDS as readonly string[]).includes(id);
export const metaName = (id: string): string => METAMAGIC.find((m) => m.id === id)?.name ?? id;
export const metaCost = (id: string): number => METAMAGIC.find((m) => m.id === id)?.cost ?? 0;

/** The options a character has to cast with: a Sorcerer's from level 2, the ones chosen in the steps or all of them when none was. */
export function metaOptions(s: ClassState | null | undefined): readonly { id: string; name: string; cost: number; does: string }[] {
  if (!s || classKeyOf(s.cls) !== "sorcerer" || s.level < META_FROM) return [];
  return metamagicOf(s);
}

// ---- which spells an option is for -------------------------------------------------------

/** What the options ask about a spell. */
export interface MetaSpell {
  name: string;
  level: number;
  castingTime: string;
  range: string;
  duration: string;
  concentration: boolean;
  /** The app rolls a saving throw for it at the casting. */
  save: boolean;
  /** The damage types the app rolls for it. */
  kinds: readonly string[];
  /** A higher spell slot lets it reach one more creature. */
  grows: boolean;
}

/** "You can target one additional creature for each spell slot level above 1": a spell Twinned Spell is for. */
export const growsWith = (scaling: string | undefined): boolean => /\b(?:target|affect) one additional (?:creature|Beast|Humanoid) for each spell slot level above\b/.test(scaling ?? "");

const many = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * Distant Spell: "When you cast a spell that has a range of at least 5 feet, you
 * can spend 1 Sorcery Point to double the spell's range. Or when you cast a
 * spell that has a range of Touch, you can spend 1 Sorcery Point to make the
 * spell's range 30 feet." Null for a range that is neither.
 */
export function distantRange(range: string): string | null {
  if (/^touch$/i.test(range.trim())) return "30 feet";
  const m = /^(\d+) (feet|foot|miles?)$/i.exec(range.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  if (unit.startsWith("mile")) return many(n * 2, "mile");
  return n >= 5 ? `${n * 2} feet` : null;
}

const MINUTES: Record<string, number> = { minute: 1, hour: 60, day: 1440 };

/**
 * Extended Spell: "When you cast a spell that has a duration of 1 minute or
 * longer, you can spend 1 Sorcery Point to double its duration to a maximum
 * duration of 24 hours." The doubled duration in words, or null for a spell
 * that is shorter, has no length of its own, or lasts 24 hours or more already.
 */
export function extendedDuration(duration: string): string | null {
  const m = /(\d+) (minute|hour|day)s?\b/i.exec(duration);
  if (!m) return null;
  const minutes = Number(m[1]) * MINUTES[m[2]!.toLowerCase()]!;
  if (minutes >= 1440) return null;
  const doubled = Math.min(1440, minutes * 2);
  const words = doubled % 1440 === 0 ? many(doubled / 60, "hour") : doubled % 60 === 0 ? many(doubled / 60, "hour") : many(doubled, "minute");
  return /^(?:concentration,? )?up to/i.test(duration.trim()) ? `up to ${words}` : words;
}

/** The length a spell's duration names, as its own words have it: "1 minute" of "Concentration, up to 1 minute". */
export const durationWords = (duration: string): string => duration.replace(/^concentration,? /i, "");

/** Why an option cannot change this spell, or "" when it can. */
export function metaUnfit(id: string, spell: MetaSpell): string {
  switch (id) {
    case "careful-spell":
    case "heightened-spell":
      return spell.save ? "" : `${metaName(id)} is for a spell that has others make a saving throw, and the app rolls none for ${spell.name}.`;
    case "distant-spell":
      return distantRange(spell.range) ? "" : `Distant Spell is for a spell with a range of at least 5 feet or of Touch, and ${spell.name} has a range of ${spell.range}.`;
    case "empowered-spell":
      return spell.kinds.length > 0 ? "" : `The app rolls no damage for ${spell.name}, so Empowered Spell has nothing to roll again.`;
    case "extended-spell":
      return extendedDuration(spell.duration) ? "" : `Extended Spell is for a spell that lasts a minute or longer and less than 24 hours, and ${spell.name} has a duration of ${spell.duration}.`;
    case "quickened-spell":
      return /^action\b/i.test(spell.castingTime) ? "" : `Quickened Spell is for a spell that takes an action, and ${spell.name} takes ${/^(?:bonus action|reaction)/i.test(spell.castingTime) ? "a " : ""}${spell.castingTime.split(",")[0]}.`;
    case "seeking-spell":
      return "Seeking Spell is offered when a spell's attack roll misses: there is nothing to ask for with the casting.";
    case "subtle-spell":
      return "";
    case "transmuted-spell":
      return spell.kinds.some((k) => (TRANSMUTE_TYPES as readonly string[]).includes(k)) ? "" : `Transmuted Spell is for a spell that deals Acid, Cold, Fire, Lightning, Poison or Thunder damage, and the app rolls none of those for ${spell.name}.`;
    case "twinned-spell":
      return spell.level >= 1 && spell.grows ? "" : `Twinned Spell is for a spell that a higher spell slot lets reach one more creature, and ${spell.name} is not one.`;
    default:
      return "There is no Metamagic option of that name.";
  }
}

// ---- what a casting may take, and what it costs ------------------------------------------

/** What of the caster the options ask about. */
export interface MetaCaster {
  who: string;
  /** Sorcerer level. */
  level: number;
  /** The options they have, by id. */
  options: readonly string[];
  /** Sorcery Points left. */
  points: number;
  /** Innate Sorcery is on. */
  innate: boolean;
  /** They have used an option without Sorcery Points this turn already (Arcane Apotheosis). */
  freeUsed: boolean;
}

/** How many options one spell takes, besides Empowered Spell and Seeking Spell. Sorcery Incarnate: "while your Innate Sorcery feature is active, you can use up to two of your Metamagic options on each spell you cast." */
export const metaMost = (c: Pick<MetaCaster, "level" | "innate">): number => (c.level >= META_TWO_FROM && c.innate ? 2 : 1);

/** Whether one option costs nothing now: Arcane Apotheosis, once on each of their turns while Innate Sorcery is on. */
export const metaFree = (c: Pick<MetaCaster, "level" | "innate" | "freeUsed">): boolean => c.level >= META_FREE_FROM && c.innate && !c.freeUsed;

export interface MetaPlan {
  ids: MetaId[];
  /** What each costs now, by id. */
  costs: Record<string, number>;
  total: number;
  /** The one Arcane Apotheosis pays for. */
  free?: MetaId;
}

/**
 * What options cost together. Arcane Apotheosis (`free`) pays for the dearest
 * one, and for Empowered Spell last: that one may come to nothing.
 */
export function metaPrice(ids: readonly string[], free: boolean): { costs: Record<string, number>; total: number; free?: string } {
  const costs: Record<string, number> = Object.fromEntries(ids.map((i) => [i, metaCost(i)]));
  const unpaid = free ? [...ids].sort((a, b) => metaCost(b) - metaCost(a) || Number(a === "empowered-spell") - Number(b === "empowered-spell"))[0] : undefined;
  if (unpaid) costs[unpaid] = 0;
  return { costs, total: ids.reduce((sum, i) => sum + (costs[i] ?? 0), 0), ...(unpaid ? { free: unpaid } : {}) };
}

/** The options asked for with a casting, held to the rules: or why not. */
export function metaPlan(asked: readonly string[], caster: MetaCaster, spell: MetaSpell): MetaPlan | { problem: string } {
  const ids: MetaId[] = [];
  for (const raw of asked) {
    if (!isMeta(raw)) return { problem: "There is no Metamagic option of that name." };
    if (!ids.includes(raw)) ids.push(raw);
  }
  if (ids.length === 0) return { ids, costs: {}, total: 0 };
  if (caster.options.length === 0) return { problem: `${caster.who} has no Metamagic: it is a Sorcerer's, from level ${META_FROM}.` };
  const lacks = ids.find((i) => !caster.options.includes(i));
  if (lacks) return { problem: `${caster.who} does not have ${metaName(lacks)}. Their Metamagic options are on their sheet.` };
  for (const i of ids) {
    const unfit = metaUnfit(i, spell);
    if (unfit) return { problem: unfit };
  }
  const counted = ids.filter((i) => !META_BESIDES.includes(i));
  const most = metaMost(caster);
  if (counted.length > most) {
    return {
      problem:
        most === 2
          ? "Two Metamagic options are the most one spell takes, with Empowered Spell besides."
          : `One Metamagic option is the most one spell takes, with Empowered Spell besides${caster.level >= META_TWO_FROM ? "; two while Innate Sorcery is on" : ""}.`,
    };
  }
  const price = metaPrice(ids, metaFree(caster));
  const { costs, total } = price;
  const free = price.free as MetaId | undefined;
  if (total > caster.points) {
    const names = ids.map(metaName);
    const said = names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return { problem: `${said} ${names.length === 1 ? "costs" : "cost"} ${many(total, "Sorcery Point")}, and ${caster.who} has ${caster.points}.` };
  }
  return { ids, costs, total, ...(free ? { free } : {}) };
}

/** Careful Spell: "choose a number of those creatures up to your Charisma modifier (minimum of one creature)." The same number of dice for Empowered Spell. */
export const metaCount = (charismaModifier: number): number => Math.max(1, charismaModifier);

// ---- Empowered Spell -------------------------------------------------------------------

/**
 * Empowered Spell: "When you roll damage for a spell, you can spend 1 Sorcery
 * Point to reroll a number of the damage dice up to your Charisma modifier
 * (minimum of one), and you must use the new rolls." The dice a player who
 * asked for it would take: those that came out below their die's average, the
 * ones furthest below first, as many as `most`. None when no die is below.
 */
export function empowerPicks(rolled: readonly Pick<DamageRolled, "dice" | "sides">[], most: number): { part: number; die: number }[] {
  const low: { part: number; die: number; short: number }[] = [];
  rolled.forEach((r, part) => {
    r.dice.forEach((n, die) => {
      const short = (r.sides + 1) / 2 - n;
      if (short > 0) low.push({ part, die, short });
    });
  });
  // A stable sort: of two dice equally far below, the one rolled first.
  return low.sort((a, b) => b.short - a.short).slice(0, Math.max(0, most)).map(({ part, die }) => ({ part, die }));
}

/** The damage with those dice thrown anew: each part's total is its dice and what was added, never below 0. */
export function empowered(rolled: readonly DamageRolled[], picks: readonly { part: number; die: number }[], die: (sides: number) => number): { rolled: DamageRolled[]; was: number[]; now: number[] } {
  const out = rolled.map((r) => ({ ...r, dice: [...r.dice] }));
  const was: number[] = [];
  const now: number[] = [];
  for (const p of picks) {
    const r = out[p.part];
    if (!r || r.dice[p.die] === undefined) continue;
    const n = die(r.sides);
    was.push(r.dice[p.die]!);
    now.push(n);
    r.dice[p.die] = n;
  }
  for (const r of out) r.total = Math.max(0, r.dice.reduce((a, b) => a + b, 0) + r.plus);
  return { rolled: out, was, now };
}

// ---- what the line keeps, and its words ------------------------------------------------

/** One option used on a casting, as the line keeps it. */
export interface MetaDone {
  id: MetaId;
  name: string;
  /** Sorcery Points spent on it. 0 when Arcane Apotheosis paid. */
  cost: number;
  says: string;
  /** Careful Spell: who is kept safe. Heightened Spell: whose saving throw has Disadvantage. */
  on?: number[];
  /** Transmuted Spell: the damage type it became. */
  kind?: string;
  free?: true;
}

/** "a 5", "an 8". */
const aNumber = (n: number): string => `${n === 8 || n === 11 || n === 18 ? "an" : "a"} ${n}`;
const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** What a casting's options were and what they cost, for the short line under it: "Quickened Spell and Subtle Spell, for 3 Sorcery Points." */
export function metaShort(done: readonly Pick<MetaDone, "name" | "cost">[]): string {
  if (done.length === 0) return "";
  const cost = done.reduce((sum, d) => sum + d.cost, 0);
  return `${listed(done.map((d) => d.name))}, for ${cost === 0 ? "no Sorcery Points" : many(cost, "Sorcery Point")}.`;
}

export const META_WORDS = {
  careful: (names: readonly string[], half: boolean): string => `Careful Spell: ${listed(names)} ${names.length === 1 ? "succeeds" : "succeed"} on the saving throw without a roll${half ? `, and ${names.length === 1 ? "takes" : "take"} no damage` : ""}.`,
  distant: (from: string, to: string): string => `Distant Spell: its range is ${to} in place of ${from}.`,
  empowered: (was: readonly number[], now: readonly number[]): string =>
    `Empowered Spell: ${many(was.length, "damage die").replace("dies", "dice")} rolled again, ${listed(was.map((n, i) => `${aNumber(n)} now ${aNumber(now[i] ?? 0)}`))}.`,
  notEmpowered: "Empowered Spell: no damage die came out below its average, so none was rolled again and no Sorcery Point was spent for it.",
  extended: (from: string, to: string, held: boolean): string => `Extended Spell: it lasts ${to} in place of ${from}${held ? ", and they have Advantage on saving throws to keep their Concentration on it" : ""}.`,
  heightened: (name: string): string => `Heightened Spell: ${name} has Disadvantage on saving throws against it.`,
  quickened: "Quickened Spell: cast as a Bonus Action.",
  subtle: "Subtle Spell: cast without a word, a gesture or materials.",
  transmuted: (from: readonly string[], to: string): string => `Transmuted Spell: its ${listed(from)} damage is ${to} damage.`,
  twinned: "Twinned Spell: it counts as cast one level higher, and reaches one more creature.",
  /** Why a saving throw against a heightened spell is harder, beside the roll. */
  harder: (spell: string): string => `Heightened Spell: Disadvantage on saving throws against ${spell}.`,
  /** Why a saving throw to keep an extended spell is easier. */
  steadier: (spell: string): string => `Extended Spell: Advantage on saving throws to keep Concentration on ${spell}.`,
} as const;

/** What the narrator is told of a casting's Metamagic, in the story's own terms: only what could be seen or not seen. */
export function metaTold(done: readonly Pick<MetaDone, "id">[]): string {
  const out: string[] = [];
  if (done.some((d) => d.id === "subtle-spell")) out.push("It is cast with no word spoken and no gesture made: nobody sees or hears the casting itself.");
  if (done.some((d) => d.id === "quickened-spell")) out.push("It is cast in an instant, with time left to act.");
  if (done.some((d) => d.id === "distant-spell")) out.push("It reaches further than such a spell does.");
  return out.join(" ");
}

/** What the play screen is told of a caster's Metamagic. */
export interface MetaView {
  options: { id: string; name: string; cost: number; does: string }[];
  /** Sorcery Points left. */
  points: number;
  /** How many options one spell takes now, besides Empowered Spell. */
  most: number;
  /** One option costs nothing now (Arcane Apotheosis). */
  free?: true;
  /** How many creatures Careful Spell keeps safe. */
  careful: number;
}

// ---- what a form asks for ----------------------------------------------------------------

/** What a form has ticked for one casting. */
export interface MetaAsk {
  ids: readonly string[];
  /** Careful Spell: who is kept safe. */
  safe: readonly number[];
  /** Heightened Spell: whose saving throw has Disadvantage. 0 for nobody chosen. */
  harder: number;
  /** Transmuted Spell: the damage type it becomes. */
  kind: string;
}

export const NO_META: MetaAsk = { ids: [], safe: [], harder: 0, kind: "" };

/** The casting a form is about to send, as far as the options ask. */
export interface MetaScene {
  /** Why each option cannot change the spell chosen, by the option's id (SpellView.unfit). */
  unfit?: Readonly<Record<string, string>>;
  /** The app rolls the spell's saving throws and damage at this casting. */
  rolls: boolean;
  /** Whom it is cast at, without the caster. */
  aimed: readonly number[];
  /** The damage types this casting deals. */
  kinds: readonly string[];
}

/** The options that change what the app rolls: with nothing rolled they have nothing to change. */
const ROLLED: readonly string[] = ["careful-spell", "empowered-spell", "heightened-spell", "transmuted-spell"];

export interface MetaAsked {
  /** Each option there is to tick, and why it cannot be ticked now. Seeking Spell is not one: it is offered at a miss. */
  options: { id: string; name: string; cost: number; does: string; why: string }[];
  /** Those ticked that fit. */
  ids: string[];
  total: number;
  /** The one that costs nothing (Arcane Apotheosis). */
  free?: string;
  /** The damage types Transmuted Spell can make it. */
  kinds: string[];
  /** What is still to say before it can be cast, or "". */
  problem: string;
  /** What goes with the casting. */
  request: { meta?: string[]; careful?: number[]; heightened?: number; transmuted?: string };
}

/** What a form's ticks come to, by the same rules the casting is held to. */
export function metaAsked(view: MetaView, ask: MetaAsk, scene: MetaScene): MetaAsked {
  const options = view.options
    .filter((o) => o.id !== "seeking-spell")
    .map((o) => ({ ...o, why: scene.unfit?.[o.id] ?? (!scene.rolls && ROLLED.includes(o.id) ? `The app rolls nothing for this casting, so ${o.name} has nothing to change.` : "") }));
  const ids = options.filter((o) => !o.why && ask.ids.includes(o.id)).map((o) => o.id);
  const has = (id: MetaId): boolean => ids.includes(id);
  const price = metaPrice(ids, view.free === true);
  const kinds = TRANSMUTE_TYPES.filter((k) => !scene.kinds.every((x) => x === k || !(TRANSMUTE_TYPES as readonly string[]).includes(x)));
  const safe = ask.safe.filter((id) => scene.aimed.includes(id));
  const harder = scene.aimed.length === 1 ? scene.aimed[0]! : scene.aimed.includes(ask.harder) ? ask.harder : 0;
  const kind = kinds.find((k) => k === ask.kind) ?? "";
  const problem = ((): string => {
    if (ids.filter((i) => !(META_BESIDES as readonly string[]).includes(i)).length > view.most) {
      return view.most === 2 ? "Two Metamagic options are the most one spell takes, with Empowered Spell besides." : "One Metamagic option is the most one spell takes, with Empowered Spell besides.";
    }
    if (price.total > view.points) return `That comes to ${many(price.total, "Sorcery Point")}, and ${view.points === 1 ? "1 is" : `${view.points} are`} left.`;
    if (has("careful-spell") && scene.aimed.length > 0 && safe.length === 0) return "Tick whom Careful Spell keeps safe.";
    if (has("careful-spell") && safe.length > view.careful) return `Careful Spell keeps ${view.careful === 1 ? "one creature" : `at most ${view.careful} creatures`} safe.`;
    if (has("heightened-spell") && scene.aimed.length > 1 && harder === 0) return "Choose who has Disadvantage on the saving throw.";
    if (has("transmuted-spell") && kind === "") return "Choose the damage type Transmuted Spell makes it.";
    return "";
  })();
  return {
    options,
    ids,
    total: price.total,
    ...(price.free ? { free: price.free } : {}),
    kinds,
    problem,
    request: {
      ...(ids.length > 0 ? { meta: ids } : {}),
      ...(has("careful-spell") && safe.length > 0 ? { careful: safe } : {}),
      ...(has("heightened-spell") && harder > 0 ? { heightened: harder } : {}),
      ...(has("transmuted-spell") && kind ? { transmuted: kind } : {}),
    },
  };
}
