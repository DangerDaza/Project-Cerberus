// What a subclass a world made for itself does in play. The subclass is data (rulebook-subclass.ts); this file is all
// there is that reads it: what it counts, what of it can be used now, and what goes with an attack or a check.
//
// Everything of it that is named beside the book's own things begins with "own-", so that nothing of a file can stand
// in for something the book has: a count called "rage" in a file is "own-rage" here.

import { packHas, thingWords } from "./rulebook-goods.ts";
import { plainName } from "./rulebook-held.ts";
import type { Mender } from "./rulebook-mend.ts";
import { reachSaid, type Reach } from "./rulebook-reach.ts";
import { type ActionDef, type Ask, type ClassState, type Resource, type SaveAsk, type UseEffect, type UseInput, type UseNow, type UsePerson, type UsesView } from "./rulebook-classes.ts";
import { BEGUN, DID, SPARED, TURNED } from "./rulebook-hits.ts";
import type { Ability } from "./rulebook.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, SKILLS, toolOf, type RollLean, type SkillId } from "./rulebook-play.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import type { DamageType } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { Apart } from "./rulebook-tell.ts";
import { numOf, type Away, type Beside, type Dice, type NumState, type OwnSubclass, type Price, type SubAfter, type SubBack, type SubWay, type SubCheck, type SubFeature, type SubGives, type SubHit, type SubSave, type SubStrike, type Order, type SubState, type SubUse, type Takes, type ToolGroup } from "./rulebook-subclass.ts";

export const OWN = "own-";
/** Whether the free die is taken first and not only when none is left. */
export const SPARE = "own-spare";
/** Before the id of something that is to be added to the next Initiative: a fight can begin at the narrator's word, with no moment to ask. */
export const READY = "own-ready-";

type Of = Pick<ClassState, "cls" | "level" | "own" | "feat" | "tools" | "scores" | "proficiency" | "picks" | "clad" | "shield" | "renames"> & { parts?: readonly ClassState[] };
/** Of somebody with more than one class, what the first of them has of something. */
const firstOf = <T>(parts: readonly ClassState[], get: (p: ClassState) => T | undefined): T | undefined => {
  for (const p of parts) {
    const x = get(p);
    if (x !== undefined) return x;
  }
  return undefined;
};
const firstWord = (words: readonly string[]): string => words.find((w) => w !== "") ?? "";

const levelOf = (s: Pick<ClassState, "level">): number => Math.min(20, Math.max(1, Math.trunc(s.level)));

/** What a feat's features were put together with last, so that everything reading one person's sheet reads one thing. */
const together = new WeakMap<readonly SubFeature[], { cls: string; own: OwnSubclass | null; both: OwnSubclass }>();

/**
 * What of the world's own someone has: their subclass, once they are of the level that brings one, and the features of a
 * feat their background gave them (rulebook-background.ts). A feat is written as a subclass's features are and played
 * by the same lines, and nothing of it can have an id a subclass's has.
 */
export function ownOf(s: Of | null | undefined): OwnSubclass | null {
  if (!s) return null;
  const cls = s.cls.trim().toLowerCase().replace(/^class:/, "");
  const own = s.own && levelOf(s) >= 3 && cls === s.own.cls ? s.own : null;
  if (!s.feat || s.feat.length === 0) return own;
  const made = together.get(s.feat);
  if (made && made.cls === cls && made.own === own) return made.both;
  const both: OwnSubclass = own ? { ...own, features: [...own.features, ...s.feat] } : { id: "feat", name: "", cls: cls as OwnSubclass["cls"], about: "", features: [...s.feat] };
  together.set(s.feat, { cls, own, both });
  return both;
}
export const numbersOf = (s: Of): NumState => ({ level: levelOf(s), proficiency: s.proficiency, scores: s.scores });

/** The features their level has brought. */
export const ownFeatures = (s: Of): SubFeature[] => s?.parts ? s.parts.flatMap((p) => ownFeatures(p)) : (ownOf(s)?.features ?? []).filter((f) => f.level <= levelOf(s));

const gather = <T>(s: Of, get: (f: SubFeature) => T[] | undefined): { x: T; feature: string }[] => ownFeatures(s).flatMap((f) => (get(f) ?? []).map((x) => ({ x, feature: f.name })));

/** The id something counted has beside the book's own: "own-focus" for one of the subclass's, and as it is for one of the class's. */
const countId = (s: Of, id: string): string => (ownOf(s)!.features.some((f) => f.counts?.some((c) => c.id === id)) ? `${OWN}${id}` : (s.renames?.[id] ?? id));
const stateId = (own: OwnSubclass, id: string): string => (own.features.some((f) => f.states?.some((c) => c.id === id)) ? `${OWN}${id}` : id);

/** What the subclass counts, with how many they have at their level. */
export function ownResources(s: Of): Resource[] {
  if (s?.parts) return s.parts.flatMap((p) => ownResources(p));
  const n = numbersOf(s);
  return gather(s, (f) => f.counts)
    .map(({ x, feature }): Resource => ({ id: `${OWN}${x.id}`, name: x.name, feature, max: numOf(x.max, n), unit: x.unit, back: x.short !== undefined && n.level >= x.short ? ("short" as const) : x.back, ...(x.empty ? { empty: true as const } : {}), ...(x.fight ? { fight: true as const } : {}), ...(x.with ? { with: stateId(ownOf(s)!, x.with) } : {}) }))
    .filter((r) => r.max > 0);
}

/** What of the subclass lasts for a while, by the id it is switched on with. */
export function ownStates(s: Of | null | undefined): Record<string, { name: string; ends: SubState["ends"]; with?: string; out?: true; group?: string }> {
  if (s?.parts) return Object.assign({}, ...s.parts.map((p) => ownStates(p)));
  const own = ownOf(s);
  if (!s || !own) return {};
  const out: ReturnType<typeof ownStates> = Object.fromEntries(gather(s, (f) => f.states).map(({ x }) => [`${OWN}${x.id}`, { name: x.name, ends: x.ends, ...(x.with ? { with: stateId(own, x.with) } : {}), ...(x.bound ? { out: true as const } : {}), ...(x.group ? { group: x.group } : {}) }]));
  for (const { x } of gather(s, (f) => f.checks)) if (x.initiative) out[`${READY}${x.id}`] = { name: `${x.name}, ready for the next fight`, ends: [] };
  if (spareOf(s)) out[SPARE] = { name: `${own.spare!.name} first`, ends: [] };
  return out;
}

/** What is switched on now and gives something: Resistance, Speed, Armor Class. */
export function ownGiven(s: Of | null | undefined, on: readonly string[]): { resist: DamageType[]; vulnerable: DamageType[]; speed: number; ac: number; acLeast: number } {
  if (s?.parts) {
    const each = s.parts.map((p) => ownGiven(p, on));
    return { resist: each.flatMap((g) => g.resist), vulnerable: each.flatMap((g) => g.vulnerable), speed: each.reduce((n, g) => n + g.speed, 0), ac: each.reduce((n, g) => n + g.ac, 0), acLeast: Math.max(...each.map((g) => g.acLeast)) };
  }
  const out = { resist: [] as DamageType[], vulnerable: [] as DamageType[], speed: 0, ac: 0, acLeast: 0 };
  if (!s || !ownOf(s)) return out;
  const n = numbersOf(s);
  for (const { x } of gather(s, (f) => f.states)) {
    if (!on.includes(`${OWN}${x.id}`)) continue;
    out.resist.push(...(x.resist ?? []));
    out.vulnerable.push(...(x.vulnerable ?? []));
    out.speed += numOf(x.speed, n);
    out.ac += numOf(x.ac, n);
  }
  for (const { x } of gather(s, (f) => f.whiles)) {
    if (!there(s, on, x)) continue;
    out.acLeast = Math.max(out.acLeast, numOf(x.acLeast, n));
    out.resist.push(...(x.resist ?? []));
    out.speed += numOf(x.speed, n);
    out.ac += numOf(x.ac, n);
  }
  return out;
}

/** One roll, as what may help it has to know it. */
export interface LeanAt {
  kind: "check" | "save" | "initiative";
  ability: Ability;
  skill?: SkillId | "";
  /** The conditions a saving throw is to avoid or end, by key. */
  against?: readonly string[];
  /** Whoever cast the spell it is against. */
  by?: number;
  /** Against a spell, or to keep one they concentrate on. */
  spell?: boolean;
  holds?: boolean;
  /** What it would deal. */
  kinds?: readonly string[];
  /** A fight is on. */
  fights?: boolean;
  /** What the roll is for, in a few words: the name of what left a saving throw to be made again. */
  label?: string;
}

/** Why others have Disadvantage on a saving throw against what someone does, one that deals these. */
export const ownBurdens = (s: Of | null | undefined, on: readonly string[], kinds: readonly string[], spell = false): string[] =>
  s?.parts ? s.parts.flatMap((p) => ownBurdens(p, on, kinds, spell)) : s && ownOf(s) ? gather(s, (f) => f.whiles).flatMap(({ x, feature }) => (x.burdens && there(s, on, x) && (x.burdens === "all" || (x.burdens === "spells" ? spell : x.burdens.some((k) => kinds.includes(k)))) ? [`${feature}: Disadvantage.`] : [])) : [];

/** What the subclass does for one roll, each with the name of its feature. */
export function ownLeans(s: Of | null | undefined, on: readonly string[], at: LeanAt): RollLean {
  if (s?.parts) {
    const each = s.parts.map((p) => ownLeans(p, on, at));
    const floor = each.flatMap((l) => l.floor ?? []).sort((a, b) => b.at - a.at)[0];
    return { better: each.flatMap((l) => l.better), worse: each.flatMap((l) => l.worse), extra: each.flatMap((l) => l.extra), ...(floor ? { floor } : {}) };
  }
  const out: RollLean = { better: [], worse: [], extra: [] };
  if (!s || !ownOf(s)) return out;
  const n = numbersOf(s);
  for (const { x, feature } of gather(s, (f) => f.leans)) {
    if (x.kind !== at.kind || !there(s, on, x)) continue;
    if (x.fights && !at.fights) continue;
    if (x.abilities && !x.abilities.includes(at.ability)) continue;
    if (x.skills && !x.skills.some((k) => k === at.skill)) continue;
    // Any one of what it is against will do.
    if ((x.against || x.spells || x.holds) && !(x.against?.some((c) => at.against?.includes(c)) || (x.spells && at.spell) || (x.holds && at.holds))) continue;
    if (x.better) out.better.push(`${feature}: Advantage.`);
    const plus = numOf(x.plus, n);
    if (plus !== 0) out.extra.push({ amount: plus, why: `${feature}: ${plus < 0 ? "\u2212" : "+"}${Math.abs(plus)}.` });
    if (x.floor !== undefined && x.floor > (out.floor?.at ?? 0)) out.floor = { at: x.floor, name: feature };
  }
  return out;
}

/** The lowest number the die of an attack roll of theirs counts as, with the name of what says so. */
export function ownFloor(s: Of | null | undefined, on: readonly string[]): { at: number; name: string } | undefined {
  if (s?.parts) return s.parts.flatMap((p) => ownFloor(p, on) ?? []).sort((a, b) => b.at - a.at)[0];
  if (!s || !ownOf(s)) return undefined;
  const floors = gather(s, (f) => f.leans).flatMap(({ x, feature }) => (x.kind === "attack" && x.floor !== undefined && there(s, on, x) ? [{ at: x.floor, name: feature }] : []));
  return floors.sort((a, b) => b.at - a.at)[0];
}
/** Why no attack roll has Advantage against them, or nothing. */
export const ownPlain = (s: Of | null | undefined, on: readonly string[]): string => s?.parts ? firstWord(s.parts.map((p) => ownPlain(p, on))) : (s && ownOf(s) ? (gather(s, (f) => f.whiles).find(({ x }) => x.plain && there(s, on, x))?.feature ?? "") : "");

/** What of the subclass gives an attack roll of theirs Advantage. `opening`: the first round is on, and the target has not had a turn. */
export const ownAims = (s: Of | null | undefined, on: readonly string[], at: { opening: boolean; /** They have hold of whoever is attacked. */ holds?: boolean }): string[] =>
  s?.parts ? s.parts.flatMap((p) => ownAims(p, on, at)) : s && ownOf(s) ? gather(s, (f) => f.aims).flatMap(({ x, feature }) => (there(s, on, x) && (!x.opening || at.opening) && (!x.holds || at.holds) ? [`${feature}: Advantage.`] : [])) : [];

/** An attack of the subclass's own that takes a Bonus Action, by its name. */
export const ownBonusStrike = (s: Of | null | undefined, attack: string): SubStrike | undefined => s?.parts ? firstOf(s.parts, (p) => ownBonusStrike(p, attack)) : (s && ownOf(s) ? gather(s, (f) => f.gives?.strikes).find((g) => g.x.bonus && g.x.name.toLowerCase() === attack.toLowerCase())?.x : undefined);

/** An attack the subclass gives that waits for something that is not on, with what it waits for, or nothing. */
export function strikeWaits(s: Of | null | undefined, on: readonly string[], attack: string): string {
  if (s?.parts) return firstWord(s.parts.map((p) => strikeWaits(p, on, attack)));
  const own = ownOf(s);
  if (!s || !own) return "";
  const x = gather(s, (f) => f.gives?.strikes).find((g) => g.x.name.toLowerCase() === attack.toLowerCase())?.x;
  return x?.on && !on.includes(stateId(own, x.on)) ? (own.features.flatMap((f) => f.states ?? []).find((st) => st.id === x.on)?.name ?? x.on) : "";
}

/** What someone does now to the attacks of others in a fight, by standing beside whoever attacks or is attacked, each with its name. */
export function ownBeside(s: Of | null | undefined, on: readonly string[]): { beside: Beside; name: string }[] {
  if (s?.parts) return s.parts.flatMap((p) => ownBeside(p, on));
  if (!s || !ownOf(s)) return [];
  return [
    ...gather(s, (f) => f.states).flatMap(({ x }) => (x.beside && on.includes(`${OWN}${x.id}`) ? [{ beside: x.beside, name: x.name }] : [])),
    ...gather(s, (f) => f.whiles).flatMap(({ x, feature }) => (x.beside && there(s, on, x) ? [{ beside: x.beside, name: feature }] : [])),
  ];
}

type Casts = readonly { spell: string; school: string; slot: boolean; level?: number; action?: boolean }[];
/** The spells of theirs, cast just now, that something can follow. */
export const followable = (a: SubAfter, casts: Casts): Casts => casts.filter((c) => (!a.slot || c.slot) && (!a.action || c.action) && (!a.schools || a.schools.includes(c.school)) && (!a.spells || a.spells.some((n) => n.toLowerCase() === c.spell.toLowerCase())));

/** The other ways someone has to cast a spell now. One that follows a spell has to come right after it. */
export const ownWays = (s: Of | null | undefined, on: readonly string[], spell: string, now: { casts: Casts; hurt: boolean }): { way: SubWay; feature: string }[] =>
  s?.parts ? s.parts.flatMap((p) => ownWays(p, on, spell, now)) : s && ownOf(s) ? gather(s, (f) => f.gives?.casts).flatMap(({ x, feature }) => (x.spell.toLowerCase() === spell.toLowerCase() && there(s, on, x) && (!x.hurt || now.hurt) && (!x.after || followable(x.after, now.casts.slice(-1)).length > 0) ? [{ way: x, feature }] : [])) : [];

/** What one of theirs costs of something counted in place of a spell slot, for each level of the spell. */
export function ownPoints(s: Of | null | undefined, spell: string): { id: string; feature: string } | undefined {
  if (s?.parts) return firstOf(s.parts, (p) => ownPoints(p, spell));
  if (!s || !ownOf(s)) return undefined;
  const f = ownFeatures(s).find((x) => x.gives?.points?.spells.some((n) => n.toLowerCase() === spell.toLowerCase()));
  return f ? { id: countId(s, f.gives!.points!.id), feature: f.name } : undefined;
}
/** The type the damage of their spells can be instead, with the feature that says so. */
export const ownTurns = (s: Of | null | undefined): { kind: DamageType; feature: string } | undefined => s?.parts ? firstOf(s.parts, (p) => ownTurns(p)) : (s && ownOf(s) ? ownFeatures(s).flatMap((f) => (f.gives?.turns ? [{ kind: f.gives.turns, feature: f.name }] : []))[0] : undefined);
/** Before the id of what is added to a spell by itself, once a turn. */
export const SPELL_PLUS = "own-spell-plus";
/** Kept on a casting that answered a blow: the blow has had its answer. */
export const SPELL_ANSWER = "own-spell-answer";
export function ownSpellPlus(s: Of | null | undefined, used: readonly string[]): { kinds: readonly DamageType[]; plus: number; feature: string } | undefined {
  if (s?.parts) return firstOf(s.parts, (p) => ownSpellPlus(p, used));
  if (!s || !ownOf(s) || used.includes(SPELL_PLUS)) return undefined;
  const f = ownFeatures(s).find((x) => x.gives?.spellPlus);
  const plus = f ? numOf(f.gives!.spellPlus!.plus, numbersOf(s)) : 0;
  return f && plus > 0 ? { kinds: f.gives!.spellPlus!.kinds, plus, feature: f.name } : undefined;
}
/** Why the damage of spells is halved for them, or nothing. */
export const ownSpellproof = (s: Of | null | undefined): string => s?.parts ? firstWord(s.parts.map((p) => ownSpellproof(p))) : (s && ownOf(s) ? (ownFeatures(s).find((f) => f.gives?.spellproof)?.name ?? "") : "");

/** What a spell of theirs that took a slot does to their ward: makes it, or mends some of it. */
export function ownWarded(s: Of | null | undefined, purse: Purse, school: string, slot: number): { id: string; name: string; by: number; on?: string } | undefined {
  if (s?.parts) return firstOf(s.parts, (p) => ownWarded(p, purse, school, slot));
  const own = ownOf(s);
  if (!s || !own) return undefined;
  const ward = ownFeatures(s).find((f) => f.gives?.ward)?.gives?.ward;
  if (!ward || ward.school !== school) return undefined;
  const id = countId(s, ward.count);
  const r = ownResources(s).find((x) => x.id === id);
  if (!r) return undefined;
  const state = stateId(own, ward.state);
  const made = purse.on.includes(state);
  const by = Math.min(made ? ward.each * slot : r.max, r.max - (purse.left[id] ?? 0));
  return by > 0 || !made ? { id, name: r.name, by, ...(made ? {} : { on: state }) } : undefined;
}

/** Whether a use of the subclass brings its holder up from 0 Hit Points themselves. */
export const ownRises = (s: Of | null | undefined, action: string): boolean => s?.parts ? s.parts.some((p) => ownRises(p, action)) : !!s && !!ownOf(s) && gather(s, (f) => f.uses).some(({ x }) => `${OWN}${x.id}` === action && x.does === "rouse");

/** Whether the subclass lets a cantrip take the place of one attack. */
export const ownCantrip = (s: Of | null | undefined): boolean => s?.parts ? s.parts.some((p) => ownCantrip(p)) : !!s && !!ownOf(s) && ownFeatures(s).some((f) => f.gives?.cantrip);

/** How many attacks a spell can take the place of, and of which level at most, or nothing. */
export const ownWarcast = (s: Of | null | undefined): { attacks: number; most: number } | undefined => s?.parts ? firstOf(s.parts, (p) => ownWarcast(p)) : (s && ownOf(s) ? ownFeatures(s).flatMap((f) => (f.gives?.warcast ? [f.gives.warcast] : [])).at(-1) : undefined);
/** Whether Steady Aim leaves them their movement. */
export const ownSteady = (s: Of | null | undefined): boolean => s?.parts ? s.parts.some((p) => ownSteady(p)) : !!s && !!ownOf(s) && ownFeatures(s).some((f) => f.gives?.steady);

/** The feature that has a 1 on these dice of theirs thrown again, or nothing. */
export const ownRethrows = (s: Of | null | undefined, what: "healing" | "unarmed"): string => s?.parts ? firstWord(s.parts.map((p) => ownRethrows(p, what))) : (s && ownOf(s) ? (ownFeatures(s).find((f) => f.gives?.rethrows?.includes(what))?.name ?? "") : "");
/**
 * A die of which a 1 is thrown again once: "reroll the die, and you must use the new roll". `done` counts how often it was.
 */
export function rethrown(roll: (sides: number) => number, done: () => void): (sides: number) => number {
  return (sides) => {
    const n = roll(sides);
    if (n !== 1 || sides <= 1) return n;
    done();
    return roll(sides);
  };
}
/** What the story has to be asked for what they use: who has a Hit Point Die left, what they carry. */
export function ownWants(s: Of | null | undefined): { hitDice: boolean; pack: boolean } {
  if (s?.parts) {
    const each = s.parts.map(ownWants);
    return { hitDice: each.some((w) => w.hitDice), pack: each.some((w) => w.pack) };
  }
  const uses = s && ownOf(s) ? ownFeatures(s).flatMap((f) => f.uses ?? []) : [];
  return { hitDice: uses.some((u) => u.theirs), pack: uses.some((u) => u.kit || u.makes) };
}
export const rethrownWhy = (feature: string, times: number): string => `${feature}: ${times === 1 ? "a 1 was" : `${times} dice showing a 1 were`} thrown again, and the new roll stands.`;
/** How many of those who rest with them they give Heroic Inspiration as the rest ends, and with what kind of tool. */
export function ownHeartens(s: Of | null | undefined): { count: number; group: ToolGroup; feature: string } | undefined {
  if (s?.parts) return firstOf(s.parts, (p) => ownHeartens(p));
  const f = s && ownOf(s) ? ownFeatures(s).find((x) => x.gives?.heartens) : undefined;
  return f ? { count: numOf(f.gives!.heartens!.count, numbersOf(s!)), group: f.gives!.heartens!.group, feature: f.name } : undefined;
}

/** Whether they drag whoever they hold at no extra cost, one of their own size or smaller. */
export const ownDrags = (s: Of | null | undefined): boolean => s?.parts ? s.parts.some((p) => ownDrags(p)) : !!s && !!ownOf(s) && ownFeatures(s).some((f) => f.gives?.drags);
/** Why somebody has Advantage or Disadvantage on a roll that a feature of this one's is about: the feature's name, or "". */
export const ownPoint = (s: Of | null | undefined, what: "dogged" | "breaks" | "fleet"): string => s?.parts ? firstWord(s.parts.map((p) => ownPoint(p, what))) : (s && ownOf(s) ? (ownFeatures(s).find((f) => f.gives?.[what])?.name ?? "") : "");
/** The damage types of theirs that ignore Resistance, with the feature that says so. */
export function ownPierces(s: Of | null | undefined, spell = false): { kinds: readonly DamageType[]; feature: string } | undefined {
  if (s?.parts) {
    const each = s.parts.flatMap((p) => ownPierces(p, spell) ?? []);
    return each[0] && { kinds: each.flatMap((p) => p.kinds), feature: each[0].feature };
  }
  const spells = spell && s && ownOf(s) ? ownFeatures(s).filter((x) => x.gives?.types?.does === "spells") : [];
  if (spells.length > 0) return { kinds: [...spells.flatMap((x) => x.gives!.types!.from), ...(ownPierces(s)?.kinds ?? [])], feature: spells[0]!.name };
  const f = s && ownOf(s) ? ownFeatures(s).find((x) => x.gives?.pierces) : undefined;
  return f && { kinds: f.gives!.pierces!, feature: f.name };
}
/** What someone's defences are against damage of theirs: without the Resistance it ignores, with why where that changes anything. */
export function pierced<V extends { resist: DamageType[] }>(s: Of | null | undefined, v: V, kinds: readonly string[], spell = false): { v: V; why: string } {
  const p = ownPierces(s, spell);
  const through = p ? v.resist.filter((k) => p.kinds.includes(k)) : [];
  if (through.length === 0) return { v, why: "" };
  const met = through.filter((k) => kinds.includes(k));
  return { v: { ...v, resist: v.resist.filter((k) => !through.includes(k)) }, why: met.length > 0 ? `${p!.feature}: Resistance to ${met.join(" and ")} damage is ignored.` : "" };
}
/** The damage dice of a spell with each 1 counted as a 2, where a feature of theirs has it so for that type. */
export function ownTwos<R extends { kind: string; dice: number[]; total: number }>(s: Of | null | undefined, rolls: readonly R[]): R[] {
  if (s?.parts) return s.parts.reduce<R[]>((now, p) => ownTwos(p, now), [...rolls]);
  const kinds = s && ownOf(s) ? ownFeatures(s).flatMap((x) => (x.gives?.types?.does === "spells" ? x.gives.types.from : [])) : [];
  return rolls.map((r) => {
    const ones = kinds.some((k) => k === r.kind) ? r.dice.filter((n) => n === 1).length : 0;
    return ones > 0 ? { ...r, dice: r.dice.map((n) => (n === 1 ? 2 : n)), total: r.total + ones } : r;
  });
}
/** What a 20 on the d20 of an attack roll that hits adds to the damage, with the feature that says so. */
export function ownFury(s: Of | null | undefined): { plus: number; feature: string } | undefined {
  if (s?.parts) return firstOf(s.parts, (p) => ownFury(p));
  const f = s && ownOf(s) ? ownFeatures(s).find((x) => x.gives?.fury) : undefined;
  return f && { plus: s!.scores[f.gives!.fury!], feature: f.name };
}
/** What does not trouble a ranged attack of theirs, taken out of how it is made, with why. */
export function ownShot<I extends { close: boolean; longRange: boolean; crowded: boolean; closeFree?: boolean; cover: "none" | "half" | "three-quarters" | "total" }>(s: Of | null | undefined, input: I, by: { ranged: boolean; spell?: boolean; weapon?: boolean; crossbow?: boolean }): { input: I; why: string[] } {
  const why: string[] = [];
  let now = input;
  if (s?.parts) {
    for (const p of s.parts) {
      const mine = ownShot(p, now, by);
      now = mine.input;
      why.push(...mine.why);
    }
    return { input: now, why };
  }
  if (!s || !by.ranged || !ownOf(s)) return { input, why };
  for (const f of ownFeatures(s)) {
    const g = f.gives?.shots;
    if (!g || (g.for === "spells") !== (by.spell === true) || (g.for === "crossbows" && !by.crossbow)) continue;
    // "your ranged attacks with weapons" pass cover by, a thrown one too; the rest is for Ranged weapons.
    const own = g.for !== "weapons" || by.weapon === true;
    const said: string[] = [];
    if (g.close && own && !now.closeFree && (now.close || now.crowded)) {
      now = { ...now, closeFree: true };
      said.push("an enemy within 5 feet");
    }
    if (g.far && own && now.longRange) {
      now = { ...now, longRange: false };
      said.push("long range");
    }
    if (g.cover && (now.cover === "half" || now.cover === "three-quarters")) {
      now = { ...now, cover: "none" };
      said.push("cover");
    }
    if (said.length > 0) why.push(`${f.name}: ${said.join(" and ")} makes no difference.`);
  }
  return { input: now, why };
}
/** The feet a spell with an attack roll reaches farther for them. */
export const ownSpellReach = (s: Of | null | undefined): number => s?.parts ? s.parts.reduce((n, p) => n + ownSpellReach(p), 0) : (s && ownOf(s) ? ownFeatures(s).reduce((n, f) => n + (f.gives?.shots?.reach ?? 0), 0) : 0);
/** The feature that lets them ignore the Loading property of crossbows, that adds the ability modifier to the extra attack with one, or "". */
export const ownBolts = (s: Of | null | undefined, what: "loads" | "adds"): string => s?.parts ? firstWord(s.parts.map((p) => ownBolts(p, what))) : (s && ownOf(s) ? (ownFeatures(s).find((f) => f.gives?.[what])?.name ?? "") : "");
const BLOWS: readonly string[] = ["Bludgeoning", "Piercing", "Slashing"];
/** An attack's damage as it reaches somebody whose feature takes some off in Heavy armor. Each lot gives what it has, until all of it is off. */
export function ownSoaks<R extends { kind: string; total: number }>(s: Of | null | undefined, heavy: boolean, rolls: readonly R[]): { rolls: readonly R[]; why: string } {
  if (s?.parts) return s.parts.reduce<{ rolls: readonly R[]; why: string }>((now, p) => { const mine = ownSoaks(p, heavy, now.rolls); return { rolls: mine.rolls, why: [now.why, mine.why].filter(Boolean).join(" ") }; }, { rolls, why: "" });
  const f = s && heavy && ownOf(s) ? ownFeatures(s).find((x) => x.gives?.soaks !== undefined) : undefined;
  const most = f ? numOf(f.gives!.soaks, numbersOf(s!)) : 0;
  let left = most;
  const out = rolls.map((r) => {
    const off = BLOWS.includes(r.kind) ? Math.min(left, r.total) : 0;
    left -= off;
    return off > 0 ? { ...r, total: r.total - off } : r;
  });
  return left < most ? { rolls: out, why: `${f!.name}: ${most - left} less damage in Heavy armor.` } : { rolls, why: "" };
}
/** The feature that can leave a spell slot of level 1 to 4 unspent, or nothing. */
export const ownRecalls = (s: Of | null | undefined): string => s?.parts ? firstWord(s.parts.map((p) => ownRecalls(p))) : (s && ownOf(s) ? (ownFeatures(s).find((f) => f.gives?.recalls)?.name ?? "") : "");

/** How many attacks the subclass gives with one Attack action, when it says. */
export const ownAttacks = (s: Of | null | undefined): number => s?.parts ? Math.max(...s.parts.map((p) => ownAttacks(p))) : (s && ownOf(s) ? Math.max(1, ...ownFeatures(s).map((f) => numOf(f.gives?.attacks, numbersOf(s)))) : 1);

/** The free die in place of one that is counted, from the level that brings it. */
function spareOf(s: Of): { id: string; sides: number; name: string } | null {
  const spare = ownOf(s)?.spare;
  return spare && levelOf(s) >= spare.from ? { id: `${OWN}${spare.id}`, sides: spare.sides, name: spare.name } : null;
}

/** Whether something is theirs now: chosen, begun, and not for a later level. */
function there(s: Of, on: readonly string[], x: { pick?: string; on?: string; not?: readonly string[]; from?: number; below?: number; unclad?: boolean; shielded?: boolean }): boolean {
  const own = ownOf(s)!;
  if (x.from !== undefined && levelOf(s) < x.from) return false;
  if (x.below !== undefined && levelOf(s) >= x.below) return false;
  if (x.unclad && s.clad) return false;
  if (x.shielded && !s.shield) return false;
  if (x.on && !on.includes(stateId(own, x.on))) return false;
  if ((x.not ?? []).some((id) => on.includes(stateId(own, id)))) return false;
  if (x.pick) {
    const [pick, option] = x.pick.split(":");
    if (!(s.picks?.[`${OWN}${pick}`] ?? []).includes(option!)) return false;
  }
  return true;
}

export interface Purse {
  /** What is left of each counted thing. */
  left: Readonly<Record<string, number>>;
  on: readonly string[];
  /** The free die of this turn has been had. */
  spared?: boolean;
}

/** The same, from what the play screen is told of someone's features. */
export const purseOf = (view: Pick<UsesView, "counted" | "on" | "used"> | undefined): Purse => ({
  left: Object.fromEntries((view?.counted ?? []).map((c) => [c.id, c.left])),
  on: (view?.on ?? []).map((o) => o.id),
  ...(view?.used?.includes(SPARED) ? { spared: true } : {}),
});

interface Paid {
  cost?: { id: string; by: number };
  /** The die is the free one. */
  spared?: true;
  sides?: number;
  /** A spell slot of this level at least. */
  slot?: number;
}

/** How something is paid for now: with what is counted, or with the free die once a turn. */
function payFor(s: Of, purse: Purse, price: Price | undefined, rolls: boolean): Paid {
  if (!price) return {};
  if (price.id === "slot") return { slot: numOf(price.by, numbersOf(s)) };
  const cost = { id: countId(s, price.id), by: numOf(price.by, numbersOf(s)) };
  const spare = spareOf(s);
  if (rolls && spare?.id === cost.id && !purse.spared && ((purse.left[cost.id] ?? 0) < cost.by || purse.on.includes(SPARE))) return { spared: true, sides: spare.sides };
  if (price.or && (purse.left[cost.id] ?? 0) < cost.by) {
    const by = numOf(price.or.by, numbersOf(s));
    return price.or.id === "slot" ? { slot: by } : { cost: { id: countId(s, price.or.id), by } };
  }
  return { cost };
}

/** The lowest slot left of a level or higher. */
const slotFrom = (slots: UseNow["slots"], level: number): UseNow["slots"][number] | undefined => [...slots].sort((a, b) => a.level - b.level).find((x) => x.level >= level && x.left > 0);

/** How many of a price they may spend at once. */
const mostOf = (s: Of, now: Pick<UseNow, "left">, price: Price, cost: { id: string; by: number }): number => Math.max(cost.by, Math.min(numOf(price.most, numbersOf(s)), now.left[cost.id] ?? 0));

const partOf = (s: Of, d: Dice, sides?: number): { count: number; sides: number; plus: number } => {
  const n = numbersOf(s);
  return { count: Math.max(0, numOf(d.count, n)), sides: sides ?? numOf(d.sides, n), plus: numOf(d.plus, n) };
};
const sum = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
/** "1d8 + 3" */
const shape = (d: { count: number; sides: number; plus: number }): string => [d.count > 0 ? `${d.count}d${d.sides}` : "", d.plus !== 0 || d.count === 0 ? String(Math.abs(d.plus)) : ""].filter((x) => x !== "").join(d.plus < 0 ? " \u2212 " : " + ");

export const dcOf = (s: Of, save: SubSave): number => 8 + s.proficiency + Math.max(...save.dc.map((a) => abilityModifier(s.scores[a])));

/** What something of the subclass gives to someone, as the line keeps it. */
export function givenBy(s: Of, by: number, from: string, g: SubGives, to: { personId: number; name: string }, rolled: number, dice?: { count: number; sides: number; plus: number }, save?: SubSave, picked?: string): Given {
  const amount = g.amount === undefined ? undefined : g.amount === "roll" ? rolled : numOf(g.amount, numbersOf(s));
  // Read by the same rules as a class's own: a saving throw each turn, and what ends it early.
  const early = { ...(g.repeats && save ? { save: { ability: save.ability, dc: dcOf(s, save) } } : {}), ...(g.hurt ? { hurt: true as const } : {}), ...(g.bound ? { bound: true as const } : {}), ...(g.alone ? { alone: true as const } : {}), ...(g.shows ? { shows: true as const } : {}), ...(g.stirs ? { stirs: true as const } : {}), ...(g.holds ? { spell: g.holds } : {}), ...(g.ability ? { ability: g.ability === "pick" ? (picked ?? "str") : g.ability } : {}) };
  return { what: g.what, personId: to.personId, who: to.name, by, source: from, until: g.until, ...early, ...(amount === undefined ? {} : { amount }), ...(g.dice && dice ? { dice } : {}) };
}

// ---- used by pressing it -----------------------------------------------------------------------

const TAKES_WORDS: Readonly<Record<Takes, string>> = {
  action: "An action",
  magic: "A Magic action",
  bonus: "A Bonus Action",
  reaction: "A Reaction",
  attack: "One attack of the Attack action",
  strike: "One of their Unarmed Strikes this turn",
  free: "No action",
};

const named = (text: string, who: string, target: string): string => text.replaceAll("{who}", who).replaceAll("{target}", target);

/**
 * What the subclass has for a roll that has just failed (rulebook-mend.ts): a die for an ability check, or a saving
 * throw made again. `self`: the roll is their own. Without it, what they can do for somebody else's.
 */
export function ownMenders(s: ClassState, purse: Purse, self: boolean): Mender[] {
  if (s?.parts) return s.parts.flatMap((p) => ownMenders(p, purse, self));
  if (!ownOf(s)) return [];
  const n = numbersOf(s);
  return gather(s, (f) => f.uses).flatMap(({ x }): Mender[] => {
    if ((!x.mends && x.again === undefined) || !there(s, purse.on, x) || !(self ? x.who !== "other" : x.who === "any" || x.who === "other")) return [];
    const { cost } = payFor(s, purse, x.cost, false);
    if (x.cost && (!cost || (purse.left[cost.id] ?? 0) < cost.by)) return [];
    const plus = x.mends ? numOf(x.roll!.plus, n) : numOf(x.again, n);
    return [
      {
        id: `${OWN}${x.id}`,
        name: x.name,
        kinds: x.mends ? (x.rolls ?? ["check"]) : ["save"],
        ...(x.mends ? { die: numOf(x.roll!.sides, n), ...(numOf(x.roll!.count, n) > 1 ? { dice: numOf(x.roll!.count, n) } : {}), ...(x.spoils ? { spoils: true as const } : {}) } : { anew: true as const }),
        ...(plus !== 0 ? { plus } : {}),
        ...(cost ? { spent: cost } : {}),
        ...(x.mends === "kept" ? { ifMade: true as const } : {}),
        ...(x.takes === "reaction" ? { reaction: true as const } : {}),
        ...(x.skilled ? { skilled: true as const } : {}),
        ...(ownReach(x) ? { feet: ownReach(x)!.feet } : {}),
      },
    ];
  });
}

/** Everything the subclass lets someone use, in the shape the class's own uses have. */
export function ownActions(s: ClassState, now: UseNow, auto = false): ActionDef[] {
  if (s?.parts) return s.parts.flatMap((p) => ownActions(p, now, auto));
  const own = ownOf(s);
  if (!own) return [];
  const out: ActionDef[] = [];
  for (const { x, feature } of gather(s, (f) => f.uses)) {
    // What mends a roll that failed is offered at that roll and is no button (ownMenders).
    if (x.mends || x.again !== undefined) continue;
    if ((x.auto !== undefined) !== auto || !there(s, now.on, x)) continue;
    const paid = payFor(s, now, x.cost, x.roll !== undefined);
    const slot = paid.slot === undefined ? undefined : slotFrom(now.slots, paid.slot);
    out.push({
      id: `${OWN}${x.id}`,
      name: x.name,
      feature,
      has: () => true,
      takes: x.takes,
      ...(paid.cost ? { cost: paid.cost } : {}),
      says: () => `${TAKES_WORDS[x.takes]}: ${x.says}${paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : slot ? ` It takes a level ${slot.level} spell slot now.` : x.cost?.or && paid.cost && paid.cost.id !== countId(s, x.cost.id) ? ` It takes ${paid.cost.by} ${countName(s, paid.cost.id)} now.` : ""}`,
      reach: () => ownReach(x),
      asks: () => [...asksOf(s, x, now), ...(x.cost?.most !== undefined && !x.cost.fit && paid.cost ? [{ kind: "amount" as const, label: "How many are spent", min: paid.cost.by, max: mostOf(s, now, x.cost, paid.cost), start: paid.cost.by }] : [])],
      blocked: () => (paid.slot !== undefined && !slot ? `Nothing is left to pay for it, and no spell slot of level ${paid.slot} or higher.` : blockedBy(s, own, x, now)),
      run: ({ input, roll }) => runUse(s, own, x, now, paid, input, roll),
    });
  }
  if (auto) return out;
  for (const { x, feature } of gather(s, (f) => f.checks)) {
    if (!x.initiative || !there(s, now.on, x)) continue;
    const id = `${READY}${x.id}`;
    const on = now.on.includes(id);
    out.push({
      id: on ? `${id}-end` : id,
      name: on ? `${x.name}: not for the next fight` : `${x.name}: with the next Initiative`,
      feature,
      has: () => true,
      takes: "free",
      says: () => (on ? "No action: nothing is added when the next fight begins." : "No action: added to their Initiative when the next fight begins, and paid for then."),
      run: () => ({ ...(on ? { off: id } : { on: id }), line: on ? `${now.who} lets their guard down.` : `${now.who} is ready for trouble.` }),
    });
  }
  const spare = spareOf(s);
  if (spare) {
    const first = now.on.includes(SPARE);
    out.push({
      id: first ? `${SPARE}-end` : SPARE,
      name: first ? `${spare.name}: only when none is left` : `${spare.name}: take the free die first`,
      feature: spare.name,
      has: () => true,
      takes: "free",
      says: () => (first ? `No action: the free d${spare.sides} is taken only when nothing is left to spend.` : `No action: once a turn the free d${spare.sides} is rolled and nothing is spent, whatever is left.`),
      run: () => ({ ...(first ? { off: SPARE } : { on: SPARE }), line: `${now.who} ${first ? "gives all they have again" : "holds something back"}.` }),
    });
  }
  return out;
}

const ORDER_NAMES: Readonly<Record<Order, string>> = { strike: "Strike", dash: "Run (Dash)", disengage: "Slip away (Disengage)", dodge: "Guard itself (Dodge)", help: "Help" };
/** What a companion can be told now. Help names whom it helps. */
const ordersOf = (x: SubUse, now: UseNow): { id: string; name: string }[] =>
  (x.commands?.acts ?? []).flatMap((act) =>
    act === "help" ? now.people.filter((p) => p.personId !== now.companion?.personId && !p.down && !now.companion?.foes.includes(p.personId)).map((p) => ({ id: `help-${p.personId}`, name: `Help ${p.name}` })) : [{ id: act, name: ORDER_NAMES[act] }],
  );
/** The names of the companions a use can call, those their level gives. */
const callable = (s: Of, x: SubUse): { id: string; name: string }[] => gather(s, (f) => f.companions).flatMap(({ x: c }) => (x.brings?.includes(c.id) ? [{ id: c.id, name: c.name }] : []));

/** The uses that have a companion strike, and what is chosen for each: first the one that leaves its holder's attacks alone. */
export const strikeOrders = (s: Of | null | undefined): { action: string; choice?: string }[] =>
  s?.parts ? s.parts.flatMap((p) => strikeOrders(p)) : s
    ? gather(s, (f) => f.uses)
        .filter(({ x }) => x.commands?.acts.includes("strike"))
        .sort((a, b) => Number(a.x.takes === "attack") - Number(b.x.takes === "attack"))
        .map(({ x }) => ({ action: `${OWN}${x.id}`, ...(x.commands!.acts.length > 1 ? { choice: "strike" } : {}) }))
    : [];

/** Whether a word for a Bonus Action has a companion act, and so also try to get out of a grip: "some other action". */
export const commandsQuick = (s: Of | null | undefined): boolean => s?.parts ? s.parts.some((p) => commandsQuick(p)) : !!s && gather(s, (f) => f.uses).some(({ x }) => x.commands && !x.commands.bonus && x.takes === "bonus");

/** What a use divides when no die decides it, so that the player can say who gets how much. */
const fixedShare = (s: Of, x: SubUse): number => {
  if (!x.share || !x.roll) return 0;
  const p = partOf(s, x.roll);
  return p.count === 0 ? p.plus * (x.roll.times ?? 1) : 0;
};

const rowOf = (x: SubUse, n: number): NonNullable<SubUse["table"]>[number] | undefined => x.table?.find((t) => n <= t.to) ?? x.table?.at(-1);
const slotId = (x: { level: number; pact: boolean }): string => `${x.pact ? "pact" : "slot"}-${x.level}`;
/** The spent spell slots a use can bring back: of a lower level than the last spell it can follow. */
function slotsBack(x: SubUse, now: UseNow): UseNow["slots"] {
  const cast = x.after ? followable(x.after, now.casts ?? []).at(-1) : undefined;
  return now.slots.filter((y) => y.left < y.of && y.level < (cast?.level ?? 0) && y.level <= (x.slotBack ?? 0));
}

/** How far it reaches, for what is used on somebody else: as its file counts it, else as its words say it. `within: 0` is no distance at all. */
export function ownReach(x: Pick<SubUse, "who" | "within" | "says">): Reach | undefined {
  if ((x.who ?? "self") === "self" || x.within === 0) return undefined;
  return x.within === undefined ? reachSaid(x.says) : { feet: x.within };
}

function asksOf(s: Of, x: SubUse, now: UseNow): Ask[] {
  const fixed = fixedShare(s, x);
  const asks: Ask[] = [];
  if (x.brings && callable(s, x).length > 1) asks.push({ kind: "choice", label: "Who comes", options: callable(s, x) });
  if (x.commands && ordersOf(x, now).length > 1) asks.push({ kind: "choice", label: "What it is to do", options: ordersOf(x, now) });
  const who = x.who ?? "self";
  if (x.share && fixed) asks.push({ kind: "share", label: x.does === "heal" ? "Hit Points for each" : "Temporary Hit Points for each", total: fixed });
  else if (who === "many") asks.push({ kind: "targets", label: x.upTo ? `Who it is used on, ${x.upTo} at most` : "Who it is used on", ...(x.upTo ? { self: true as const, most: x.upTo } : {}) });
  else if (x.answers && who !== "self") {
    // Only whoever that blow hurt.
    const hurt = now.people.filter((p) => answered(x, p, now)).map((p) => p.personId);
    asks.push({ kind: "target", label: "Who it is used on", self: hurt.includes(now.personId), others: true, only: hurt });
  } else if (x.inspired) {
    const at = struckBy(now)?.at.personId;
    asks.push({ kind: "target", label: "Who was hit", self: false, others: true, only: at === undefined ? [] : [at] });
  } else if (x.theirs) {
    // Only somebody with a Hit Point Die left to spend.
    const only = now.people.filter((p) => !p.dead && (p.hitDice?.left ?? 0) > 0 && (who === "self" ? p.personId === now.personId : who === "any" || p.personId !== now.personId)).map((p) => p.personId);
    if (who !== "self") asks.push({ kind: "target", label: "Who it is used on", self: only.includes(now.personId), others: true, only });
  } else if (who !== "self") asks.push({ kind: "target", label: x.orders ? "Who strikes" : "Who it is used on", self: who === "any", others: true });
  if (x.makes) asks.push({ kind: "choice", label: "What they make", options: makeable(s, x, now).map((m) => ({ id: m.id, name: `${m.thing} (${m.tool})` })) });
  if (x.orders) asks.push({ kind: "choice", label: "Whom they strike", options: now.people.filter((p) => p.personId !== now.personId && !p.down).map((p) => ({ id: String(p.personId), name: p.name })) });
  else if (x.lifts && !x.lifts.all) asks.push({ kind: "choice", label: "What it ends", options: [{ id: "none", name: "Nothing" }, ...x.lifts.what.map((k) => ({ id: k, name: k[0]!.toUpperCase() + k.slice(1) }))] });
  else if (x.draws) asks.push({ kind: "choice", label: "Which die", options: (now.kept?.[x.draws.from] ?? []).map((n, i) => ({ id: `${n}-${i}`, name: rowOf(x, n) ? `${n}: ${rowOf(x, n)!.says}` : String(n) })) });
  else if (x.chooses) asks.push({ kind: "choice", label: "What happens", options: x.table!.filter((t) => !t.never).map((t) => ({ id: String(t.to), name: t.says })) });
  else if (x.slotBack !== undefined) asks.push({ kind: "choice", label: "The spell slot that comes back", options: slotsBack(x, now).map((y) => ({ id: slotId(y), name: `Level ${y.level}` })) });
  else if (x.gives?.some((g) => g.ability === "pick") && !chosenWith(x, now)) asks.push({ kind: "choice", label: "Which saving throws", options: ABILITIES.map((a) => ({ id: a, name: ABILITY_NAME[a] })) });
  else if (x.kinds && x.kinds.length > 1 && !x.inspired) asks.push({ kind: "choice", label: "The damage type", options: x.kinds.map((k) => ({ id: k, name: k })) });
  return asks;
}

/** What they can make now: with each tool they are proficient with and, where it is written down what they carry, have with them. */
const makeable = (s: Of, x: SubUse, now: UseNow): { id: string; thing: string; tool: string }[] =>
  (x.makes ?? []).flatMap((m) => {
    const tool = toolOf(m.tool)?.name ?? "";
    if (!s.tools?.includes(m.tool) || (now.pack && !packHas(now.pack, tool))) return [];
    return m.things.map((thing, i) => ({ id: `${m.tool}-${i}`, thing, tool }));
  });

/** The ability that was chosen with the spell it lasts as long as, when that spell asks for one: Hex. */
const chosenWith = (x: SubUse, now: UseNow): Ability | undefined => {
  const spell = x.gives?.find((g) => g.ability === "pick" && g.holds)?.holds?.toLowerCase();
  const chosen = now.holds && now.holds.spell.toLowerCase() === spell ? now.holds.choice.toLowerCase() : "";
  return ABILITIES.find((a) => ABILITY_NAME[a].toLowerCase() === chosen);
};

/** Who holds a Bardic Inspiration die of theirs and has just landed a hit, and on whom. */
const struckBy = (now: UseNow): { holder: UsePerson; at: UsePerson; kind: string } | undefined => {
  const holder = now.people.find((p) => p.personId === now.struck?.by && p.dieBy === now.personId);
  const at = now.people.find((p) => p.personId === now.struck?.at);
  return holder && at ? { holder, at, kind: now.struck!.kind } : undefined;
};

/** Whether someone has just been hurt in the way a use answers, and may be the one it is used on. */
function answered(x: SubUse, p: UsePerson, now: UseNow): boolean {
  const who = x.who ?? "self";
  const self = p.personId === now.personId;
  if (who === "self" ? !self : who !== "any" && self) return false;
  if (x.inspired && p.dieBy !== now.personId) return false;
  const blow = self ? (now.blow ?? p.blow) : p.blow;
  if (x.foe?.kinds && !x.foe.kinds.some((k) => k === now.blow?.kind)) return false;
  const rolled = x.does === "miss" || x.does === "armor" || x.does === "again";
  // The attack roll is changed as it lands. In a fight the app stops there and asks, and afterwards it is too late;
  // and the same thing answers the same blow once.
  if ((rolled && blow?.past) || blow?.used?.includes(`${OWN}${x.id}/${now.personId}`)) return false;
  return !!blow && (!rolled || blow.how !== undefined) && (x.answers !== "melee" || blow.how === "melee") && (x.does !== "stand" || p.down);
}

/** Who is elsewhere after something, as the line keeps it. */
export const awayOf = (a: Away, by: number, target: number): Apart[] => (a === "self" ? [{ personId: by }] : [{ personId: target, ...(a === "drawn" ? { near: by } : {}) }]);

/** Whether what something follows was used once more this turn than the thing itself. */
function followed(own: OwnSubclass, x: { id: string; follows: string }, used: readonly string[] = [], turned = false): boolean {
  const first = own.features.some((f) => [...(f.uses ?? []), ...(f.hits ?? [])].some((u) => u.id === x.follows)) ? `${OWN}${x.follows}${turned ? TURNED : ""}` : `${DID}${x.follows}`;
  const times = (id: string): number => used.filter((u) => u === id).length;
  return times(first) > times(`${OWN}${x.id}`);
}

/** Why nothing can be done with a companion now, or nothing. */
function companionBlocks(s: Of, x: SubUse, now: UseNow): string {
  const c = now.companion;
  if ((x.brings || x.wakes) && now.fight) return "It takes longer than a fight leaves them. It is for before one, or after.";
  if (x.brings) return callable(s, x).length > 0 ? "" : "None of them comes at their level.";
  if (x.wakes) return !c ? "No companion of theirs is here." : c.dead ? "" : `${c.name} has not fallen.`;
  if (!x.commands) return "";
  if (!c) return "No companion of theirs is here.";
  if (!c.up) return `${c.name} is down.`;
  if (now.fight && !now.fight.mine) return "Their companion acts in their own turn.";
  // Its action went on what it was told first: one thing a turn, and one more for whoever can have it use its Bonus Action.
  return !now.fight ? "" : x.commands.bonus ? (c.quick ? `${c.name} has used its Bonus Action this turn.` : "") : c.told ? `${c.name} has done this turn what it was told.` : "";
}

function blockedBy(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow): string {
  const waits = companionBlocks(s, x, now);
  if (waits) return waits;
  if (x.kit && now.pack && !packHas(now.pack, x.kit.thing)) return `They carry no ${x.kit.thing}.`;
  if (x.makes && now.fight) return "It takes longer than a fight leaves them.";
  if (x.makes && makeable(s, x, now).length === 0) return "They have no tool with them that they are proficient with and can make any of it with.";
  if (x.theirs && !now.people.some((p) => !p.dead && (p.hitDice?.left ?? 0) > 0)) return "Nobody here has a Hit Point Die left to spend.";
  if (x.answers && !now.people.some((p) => answered(x, p, now))) {
    if ((x.who ?? "self") !== "self") return "Nobody it could be used on has just been hurt that way.";
    return now.blow ? (x.foe?.kinds ? "What hurt them did no damage of that kind." : "What hurt them was no melee attack.") : "Nothing has just hurt them.";
  }
  if (x.inspired && !x.answers && !struckBy(now)) return "It goes with a hit that has just landed, by somebody who holds a Bardic Inspiration die of theirs.";
  if (x.cost?.and && (now.left[countId(s, x.cost.and.id)] ?? 0) < numOf(x.cost.and.by, numbersOf(s))) return `Nothing is left of ${countName(s, countId(s, x.cost.and.id))}.`;
  if (x.foe && now.blow?.by === null) return "Nobody is named who dealt that blow.";
  if (x.mine && now.fight && !now.fight.mine) return "It is only for their own turn.";
  if (x.acted && now.fight && !now.acted) return "It is for right after they take the Attack action or the Magic action.";
  if (x.fells && now.fight && !now.felled) return "It follows a Critical Hit of theirs with a melee attack, or one that brought someone to 0 Hit Points, in the same turn.";
  if (x.fresh && now.fight && !now.used?.includes(`${BEGUN}${stateId(own, x.on!)}`)) return "It goes with the turn that began it, and that is over.";
  if (x.follows && now.fight) {
    if (!followed(own, { id: x.id, follows: x.follows }, now.used)) return "It goes with something else they use in the same turn, and that has not been used.";
  }
  if (x.after && followable(x.after, now.casts ?? []).length === 0) return "It follows a spell of theirs in the same turn, and none that will do has been cast.";
  if (x.passes && !now.did?.some((d) => d.what === x.passes && now.people.some((p) => p.personId === d.personId && p.down))) return "It goes on to someone else only when whoever has it is down.";
  if (x.does === "rouse" && !now.people.some((p) => p.down && !p.dead)) return "Nobody is down.";
  if (x.draws && (now.kept?.[x.draws.from] ?? []).length === 0) return "No die that was kept is left.";
  if (x.slotBack !== undefined && slotsBack(x, now).length === 0) return "No spell slot of a lower level is spent.";
  if (x.once && now.used?.some((u) => u === `${OWN}${x.id}` || (x.group !== undefined && gather(s, (f) => f.uses).some(({ x: y }) => y.group === x.group && u === `${OWN}${y.id}`)))) return "It is once a turn, and this turn has had it.";
  if (x.starts && now.on.includes(stateId(own, x.starts))) return "It is on already.";
  if (x.stops && !now.on.includes(stateId(own, x.stops))) return "It is not on.";
  if (x.back && !x.back.anew) {
    const id = countId(s, x.back.id);
    const most = ownResources(s).find((r) => r.id === id)?.max;
    if (most !== undefined && (now.left[id] ?? 0) >= most) return "None of it is spent.";
  }
  return "";
}

/** What damage does to someone besides the plain, as a sentence. */
function defenceWords(p: UsePerson): string {
  const d = p.defences;
  const parts = [["Immune to", d?.immune], ["Resistant to", d?.resist], ["Vulnerable to", d?.vulnerable]] as const;
  const said = parts.flatMap(([word, kinds]) => (kinds && kinds.length > 0 ? [`${word} ${kinds.join(", ")}.`] : []));
  return `${p.name}: ${said.length > 0 ? said.join(" ") : "no Immunities, Resistances or Vulnerabilities."}`;
}

/** What a use fills of something counted: so much, for each one spent, or by the level of the slot. */
function backOf(s: Of, own: OwnSubclass, back: SubBack, now: UseNow, times: number, level: number): { id: string; by: number }[] {
  const id = countId(s, back.id);
  const left = now.left[id] ?? 0;
  const by = numOf(back.by, numbersOf(s)) * (back.each ? times : 1) * (back.slot ? level : 1);
  return [...(back.anew && left > 0 ? [{ id, by: left }] : []), { id, by: -by }];
}

function runUse(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow, paid: Paid, input: UseInput, roll: (sides: number) => number): ReturnType<ActionDef["run"]> {
  const n = numbersOf(s);
  const beast = now.companion;
  const comes = x.brings ? (callable(s, x).length > 1 ? callable(s, x).find((c) => c.id === input.choice) : callable(s, x)[0]) : undefined;
  if (x.brings && !comes) return { problem: "Say who comes." };
  const told = x.commands ? (ordersOf(x, now).length > 1 ? ordersOf(x, now).find((o) => o.id === input.choice) : ordersOf(x, now)[0]) : undefined;
  if (x.commands && !told) return { problem: "Say what it is to do." };
  const find = (id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
  const self = find(now.personId)!;
  const who = x.who ?? "self";
  const fixed = fixedShare(s, x);
  const parts = fixed ? (input.share ?? []).filter((y) => y.amount > 0) : [];
  if (parts.reduce((t, y) => t + y.amount, 0) > fixed) return { problem: `There are ${fixed} Hit Points to divide, and more were given.` };
  const targets = who === "self" ? [self] : who === "many" ? (fixed ? parts.map((y) => y.personId) : (input.targets ?? [])).map(find).filter((p): p is UsePerson => !!p && (p.personId !== now.personId || x.share === true || x.upTo !== undefined) && !p.dead) : [find(input.target)].filter((p): p is UsePerson => !!p);
  if (targets.length === 0) return { problem: "Say who it is used on." };
  if (x.upTo !== undefined && targets.length > x.upTo) return { problem: `It is for ${x.upTo} people at most.` };
  if (x.answers && !targets.every((t) => answered(x, t, now))) return { problem: `Nothing of that kind has just hurt ${targets[0]!.name}.` };
  if ((x.does === "raise") !== targets[0]!.dead && (x.does === "raise" || !x.answers)) return { problem: x.does === "raise" ? `${targets[0]!.name} is not dead.` : `${targets[0]!.name} is dead.` };
  if (who === "other" && targets[0]!.personId === now.personId) return { problem: "It is used on somebody else." };
  // The die somebody was given: thrown now, and gone.
  const struck = x.inspired && !x.answers ? struckBy(now) : undefined;
  const holder = !x.inspired ? undefined : x.answers ? targets[0]! : struck?.holder;
  if (x.inspired && (!holder?.die || (struck && struck.at !== targets[0]))) return { problem: "Nobody who holds a Bardic Inspiration die of theirs has just done that." };
  // Of a pool that several can be spent of at once, each one spent throws the dice again.
  const blow = targets[0] === self ? (now.blow ?? targets[0]!.blow) : targets[0]!.blow;
  const times = x.cost?.most !== undefined && paid.cost ? (x.cost.fit ? Math.max(paid.cost.by, Math.min(blow?.taken ?? 0, mostOf(s, now, x.cost, paid.cost))) : (input.amount ?? paid.cost.by)) : 1;
  if (x.does === "rouse" && !targets.every((t) => t.down)) return { problem: `${targets[0]!.name} is not down.` };
  if (x.cost?.most !== undefined && paid.cost && (!Number.isInteger(times) || times < paid.cost.by || times > mostOf(s, now, x.cost, paid.cost))) return { problem: `Say how many are spent: from ${paid.cost.by} to ${mostOf(s, now, x.cost, paid.cost)}.` };
  const theirs = x.theirs ? targets[0]!.hitDice : undefined;
  if (x.theirs && !(theirs && theirs.left > 0)) return { problem: `${targets[0]!.name} has no Hit Point Die left to spend.` };
  const made = x.makes ? makeable(s, x, now).find((m) => m.id === input.choice) : undefined;
  if (x.makes && !made) return { problem: "Say what they make." };
  const one = x.roll ? partOf(s, x.roll, holder?.die ?? theirs?.die ?? paid.sides) : undefined;
  const part = one && { ...one, count: one.count * times, ...(x.cost?.points ? { plus: one.plus * times } : {}) };
  // Dice that wait for an attack are thrown with its damage.
  const waits = x.orders === true || (x.gives ?? []).some((g) => g.dice);
  let again = 0;
  const throwOne = x.rethrows ? rethrown(roll, () => (again += 1)) : roll;
  const dice = part && !waits ? Array.from({ length: part.count }, () => throwOne(part.sides)) : [];
  // One of the dice that were kept takes the place of a roll.
  const kept = x.draws ? (now.kept?.[x.draws.from] ?? []) : [];
  const drawn = x.draws ? kept.find((n, i) => input.choice === `${n}-${i}`) : undefined;
  if (x.draws && drawn === undefined) return { problem: "Say which of the dice that were kept it is." };
  const chosen = x.chooses ? x.table!.find((t) => !t.never && String(t.to) === input.choice) : undefined;
  if (x.chooses && !chosen) return { problem: "Say what is to happen." };
  const picked = x.gives?.some((g) => g.ability === "pick") ? (chosenWith(x, now) ?? ABILITIES.find((a) => a === input.choice)) : undefined;
  if (!picked && x.gives?.some((g) => g.ability === "pick")) return { problem: "Say which saving throws." };
  const total = drawn !== undefined ? drawn : part && !waits ? Math.max(0, sum(dice) + part.plus) * (x.roll!.times ?? 1) : 0;
  const kind = x.kinds ? (x.kinds.find((k) => k === (struck ? struck.kind : input.choice)) ?? x.kinds[0]!) : "";
  const effects: UseEffect[] = [];
  if (x.wakes && beast) effects.push({ type: "stand", target: beast.personId, amount: find(beast.personId)?.max ?? 1 });
  const saves: SaveAsk[] = [];
  const gives: Given[] = [];
  const away: Apart[] = [];
  const given = (g: SubGives, t: UsePerson): Given => ({ ...givenBy(s, now.personId, x.name, g, g.to === "self" ? self : t, total, part, x.save, picked), ...(x.passes === g.what ? { passed: true as const } : {}) });
  for (const t of targets) {
    if (x.does === "heal" || x.does === "temp") {
      // Divided: as the player says when nothing is rolled, and evenly when dice decide, what is left over going to the first.
      const at = targets.indexOf(t);
      const amount = !x.share ? total : fixed ? parts[at]!.amount : Math.floor(total / targets.length) + (at < total % targets.length ? 1 : 0);
      effects.push({ type: x.does, target: t.personId, amount });
    }
    if (x.does === "rouse") effects.push({ type: "stand", target: t.personId, amount: Math.max(1, Math.floor(t.max / 2)) });
    if (x.does === "stand") effects.push({ type: "stand", target: t.personId, amount: Math.max(1, total) });
    if (x.does === "raise") effects.push({ type: "stand", target: t.personId, amount: Math.max(1, total) });
    if (x.does === "less") effects.push({ type: "less", target: t.personId, amount: total });
    if (x.does === "miss" || x.does === "armor" || x.does === "again" || x.does === "half") effects.push({ type: "turn", target: t.personId, how: x.does, amount: total });
    if (x.does === "harm" && !x.save) effects.push({ type: "harm", target: t.personId, amount: total, kind, ...(x.pierces ? { pierces: true as const } : {}) });
    if (x.away && !x.save) away.push(...awayOf(x.away, now.personId, t.personId));
    if (x.save) {
      const failing = (x.gives ?? []).filter((g) => !g.always).map((g) => given(g, t));
      saves.push({
        target: t.personId,
        ability: x.save.ability,
        dc: dcOf(s, x.save),
        fail: x.save.fail,
        pass: x.save.pass,
        ...(x.does === "harm" ? { damage: { amount: total, kind, onPass: x.save.half ? ("half" as const) : ("none" as const) } } : {}),
        ...(failing.length > 0 ? { gives: failing, against: failing.map((g) => g.what) } : {}),
        ...(x.away ? { away: awayOf(x.away, now.personId, t.personId) } : {}),
      });
    }
    for (const g of x.gives ?? []) {
      if ((x.save && !g.always) || (g.to === "self" && t !== targets[0])) continue;
      gives.push(given(g, t));
    }
  }
  let orders: { ally: number; target: number; dice: { count: number; sides: number; plus: number }; source: string } | undefined;
  let line = named(x.line, now.who, targets.map((t) => (t === self ? "themself" : t.name)).join(", "));
  if (x.orders) {
    const at = find(Number(input.choice));
    if (!at || at.personId === targets[0]!.personId || at.personId === now.personId) return { problem: "Say whom they are to strike." };
    orders = { ally: targets[0]!.personId, target: at.personId, dice: part ?? { count: 0, sides: 0, plus: 0 }, source: x.name };
    line = line.replaceAll("{enemy}", at.name);
  }
  const slot = paid.slot === undefined ? undefined : slotFrom(now.slots, paid.slot);
  const returned = x.slotBack === undefined ? undefined : slotsBack(x, now).find((y) => slotId(y) === input.choice);
  if (x.slotBack !== undefined && !returned) return { problem: "Say which spent spell slot comes back." };
  const row = chosen ?? (x.table ? rowOf(x, total)! : null);
  line = line.replaceAll("{thing}", made ? thingWords({ name: made.thing, count: 1 }) : "").replaceAll("{companion}", comes?.name ?? beast?.name ?? "their companion");
  const act = told ? ((told.id.startsWith("help-") ? "help" : told.id) as Order) : undefined;
  const helped = act === "help" ? find(Number(told!.id.slice("help-".length))) : undefined;
  if (act && beast) line = `${line}${{ strike: "", dash: ` ${beast.name} runs.`, disengage: ` ${beast.name} moves with care, and gives nobody an opening.`, dodge: ` ${beast.name} guards itself.`, help: ` ${beast.name} helps ${helped?.name ?? ""}.` }[act]}`;
  const order = act && beast ? { personId: beast.personId, who: beast.name, act, ...(helped ? { helps: helped.personId } : {}), ...(x.commands!.bonus ? { own: true as const } : {}), ...(act === "strike" ? { strikes: Math.max(1, numOf(x.commands!.strikes ?? 1, n)) } : {}) } : undefined;
  if (row) line = `${line} ${named(row.says, now.who, targets[0]!.name)}`;
  const lifts = x.lifts ? (x.lifts.all ? x.lifts.what : x.lifts.what.filter((w) => w === input.choice)) : [];
  const foe = x.foe && now.blow && now.blow.by !== null ? { target: now.blow.by, name: now.blow.byName } : null;
  const spent = [...(paid.cost ? [{ ...paid.cost, by: x.cost?.most === undefined ? paid.cost.by : times }] : []), ...(x.cost?.and ? [{ id: countId(s, x.cost.and.id), by: numOf(x.cost.and.by, n) }] : []), ...(x.back ? backOf(s, own, x.back, now, times, slot?.level ?? 0) : [])];
  const slots = [slot && { level: slot.level, by: 1, ...(slot.pact ? { pact: true as const } : {}) }, returned && { level: returned.level, by: -1, ...(returned.pact ? { pact: true as const } : {}) }].filter((y) => y !== undefined);
  return {
    line,
    spent,
    ...(slots.length > 0 ? { slots } : {}),
    ...(drawn !== undefined ? { drew: { from: x.draws!.from, n: drawn, ...(x.draws!.all ? { all: true as const } : {}) } } : {}),
    ...(paid.spared ? { spared: true as const } : {}),
    ...(holder ? { dieOf: holder.personId, ...(x.answers ? { reacts: holder.personId } : {}) } : {}),
    ...(x.answers ? { answered: true as const, ...(x.takes === "free" ? { goesOn: true as const } : {}), ...(targets[0] === self ? {} : { answeredFor: targets[0]!.personId }) } : {}),
    ...(x.starts || row?.starts ? { on: stateId(own, x.starts ?? row!.starts!) } : {}),
    ...(lifts.length > 0 ? { lifts: targets.map((t) => ({ target: t.personId, what: [...lifts] })) } : {}),
    ...(x.stops ? { off: stateId(own, x.stops) } : {}),
    ...(dice.length > 0 ? { dice, sides: part!.sides, plus: part!.plus, total } : {}),
    ...(x.turn?.disengage ? { what: "Disengage" } : {}),
    ...(x.turn ? { turn: { ...(x.turn.dash ? { dash: true } : {}), ...(x.turn.feet ? { feet: x.turn.feet } : {}), ...(x.turn.action || x.turn.attacks || x.turn.strikes || x.turn.quick ? { gives: { ...(x.turn.quick ? { quick: true } : {}), ...(x.turn.action ? { action: x.turn.action } : {}), ...(x.turn.attacks ? { attacks: x.turn.attacks } : {}), ...(x.turn.strikes ? { strikes: x.turn.strikes } : {}) } } : {}) } } : {}),
    ...(gives.length > 0 ? { given: gives } : {}),
    ...(away.length > 0 ? { away: [...new Map(away.map((a) => [a.personId, a])).values()] } : {}),
    ...(orders ? { orders } : {}),
    ...(comes ? { brings: comes.id } : {}),
    ...(theirs ? { hitDieOf: targets[0]!.personId } : {}),
    ...(x.kit ? { kit: x.kit.thing, ...(now.pack && ((now.kits?.[x.kit.thing] ?? 0) + 1) % x.kit.uses === 0 ? { emptied: true as const } : {}) } : {}),
    ...(made ? { made: made.thing } : {}),
    ...(order ? { order } : {}),
    ...(foe ? { foe: { target: foe.target, ...(x.foe!.back ? { back: x.foe!.back } : {}), ...(x.foe!.save ? { save: { target: foe.target, ability: x.foe!.save.ability, dc: dcOf(s, x.foe!.save), fail: x.foe!.save.fail, pass: x.foe!.save.pass } } : {}), ...(x.foe!.save && !x.foe!.back ? { guards: true as const } : {}) } } : {}),
    effects,
    saves,
    notes: x.tells ? targets.map(defenceWords) : dice.length > 0 ? [...(again > 0 ? [rethrownWhy(x.name, again)] : []), `${x.name}: ${shape(part!)}, ${dice.join(" + ")}${part!.plus ? ` ${part!.plus < 0 ? "\u2212" : "+"} ${Math.abs(part!.plus)}` : ""}${x.roll!.times ? `, ${x.roll!.times} times over` : ""} = ${total}.`] : [],
  };
}

// ---- with an attack ----------------------------------------------------------------------------------

/** One tick beside an attack. */
export interface OwnTick {
  id: string;
  name: string;
  says: string;
  start: boolean;
  kinds?: readonly DamageType[];
  when: SubHit["when"];
  /** It strikes somebody else besides, who has to be named. */
  second?: true;
  /** It is part of something else they used, and takes no Reaction. */
  free?: true;
}

export interface OwnScene {
  how: "melee" | "ranged";
  /** An Unarmed Strike and no weapon. */
  bare: boolean;
  /** The weapon's own properties, for what goes only with some of them. */
  props?: readonly string[];
  /** It is their own turn, or no fight is on. */
  mine?: boolean;
  /** What was used since this turn began, by tick. */
  used?: readonly string[];
  /** The first round of a fight is on. */
  opening?: boolean;
  /** The attack's own name. */
  name?: string;
  /** The class's own ticks that go with it. Left out: it is not known yet. */
  ticked?: readonly string[];
  /** What they have done to the target that still lasts. */
  marks?: readonly string[];
  /** The spell they keep on the target, or "" for none. Left out: it is not known. */
  held?: string;
  /** It is an Opportunity Attack. */
  flees?: boolean;
  /** The type of the attack's own damage. */
  deals?: string;
  /** It hit, and was or was not a Critical Hit. Left out: it is not thrown yet. */
  crit?: boolean;
  /** Their companion makes it: only what names its attack goes with it. */
  companion?: boolean;
}

/** What of a subclass goes with an Opportunity Attack by itself. */
export const ownFlees = (s: ClassState | null, on: readonly string[]): string[] => s?.parts ? s.parts.flatMap((p) => ownFlees(p, on)) : (s && ownOf(s) ? gather(s, (f) => f.hits).flatMap(({ x }) => (x.flees && there(s, on, x) ? [`${OWN}${x.id}`] : [])) : []);

const goesWith = (s: Of, x: SubHit, scene: OwnScene): boolean =>
  (!scene.companion || x.names !== undefined) &&
  (!x.ticks || !scene.ticked || x.ticks.some((t) => scene.ticked!.some((y) => y.split(":")[0] === t))) &&
  (!x.names || x.names.some((n) => n.toLowerCase() === scene.name?.toLowerCase())) &&
  (!x.marks || !scene.marks || scene.marks.includes(x.marks)) &&
  (!x.holds || scene.held === undefined || plainName(scene.held).toLowerCase() === plainName(x.holds).toLowerCase()) &&
  (!x.flees || scene.flees === true) &&
  (!x.deals || x.deals.some((k) => k === scene.deals)) &&
  (!x.lacks || !x.lacks.some((p) => scene.props?.includes(p))) &&
  (!x.follows || followed(ownOf(s)!, { id: x.id, follows: x.follows }, scene.used, true));

/** Whether something that is once a turn has been had this turn: itself, or another of its group that is once a turn too. */
const had = (s: Of, x: SubHit, used?: readonly string[]): boolean =>
  x.once === true && gather(s, (f) => f.hits).some(({ x: y }) => (y.id === x.id || (y.once === true && y.group !== undefined && y.group === x.group)) && used?.includes(`${OWN}${y.id}`) === true);

const fits = (s: Of, purse: Purse, x: SubHit, scene: OwnScene): boolean =>
  there(s, purse.on, x) && goesWith(s, x, scene) && (!x.reach || x.reach === scene.how) && (!x.with || (x.with === "unarmed") === scene.bare) && (!x.props || x.props.some((p) => scene.props?.includes(p))) && (!x.opening || scene.opening === true) && !(x.mine && scene.mine === false) && !had(s, x, scene.used);

/** Whether something can be paid for now. */
const pays = (purse: Purse, paid: Paid): boolean => !paid.cost || (purse.left[paid.cost.id] ?? 0) >= paid.cost.by;

/** The subclass's ticks for an attack, those they can pay for. */
export function ownTicks(s: ClassState | null, purse: Purse, scene: OwnScene): OwnTick[] {
  if (s?.parts) return s.parts.flatMap((p) => ownTicks(p, purse, scene));
  if (!s || !ownOf(s)) return [];
  const out: OwnTick[] = [];
  for (const { x } of gather(s, (f) => f.hits)) {
    if (!fits(s, purse, x, scene)) continue;
    const paid = payFor(s, purse, x.cost, x.roll !== undefined);
    if (!pays(purse, paid)) continue;
    const r = paid.cost ? resourceName(s, paid.cost.id) : "";
    out.push({
      id: `${OWN}${x.id}`,
      name: x.name,
      says: `${x.says}${paid.cost && r ? ` ${purse.left[paid.cost.id]} ${r} left.` : paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : ""}`,
      start: x.start === true,
      when: x.when,
      ...(x.kinds && x.kinds.length > 1 ? { kinds: x.kinds } : {}),
      ...(x.second ? { second: true as const } : {}),
      ...(x.follows ? { free: true as const } : {}),
    });
  }
  return out;
}
const countName = (s: Of, id: string): string => resourceName(s, id) || id.replaceAll("-", " ");
/** What happens by itself when something begins: the ids of the uses, in the order the features come. */
export const ownAuto = (s: Of | null | undefined, begun: string, on: readonly string[]): string[] => {
  if (s?.parts) return s.parts.flatMap((p) => ownAuto(p, begun, on));
  const own = ownOf(s);
  return s && own ? gather(s, (f) => f.uses).flatMap(({ x }) => (x.auto !== undefined && stateId(own, x.auto) === begun && there(s, on, x) ? [`${OWN}${x.id}`] : [])) : [];
};
const resourceName = (s: Of, id: string): string => ownResources(s).find((r) => r.id === id)?.name ?? "";

/** One thing that goes with an attack, worked out and not yet paid for. */
export interface Rider {
  id: string;
  name: string;
  x: SubHit;
  cost?: { id: string; by: number };
  spared?: true;
  dice?: { count: number; sides: number; plus: number };
  kind: DamageType | "";
  /** Of somebody with more than one class, the class it comes of. */
  from?: ClassState;
}

/**
 * What of the ticks goes with one attack that has come out as it has: those for a hit, or those for a miss. Of a group
 * only one goes with an attack, and one that has been had already (`groups`) keeps the others out.
 */
export function ridersOf(s: ClassState | null, purse: Purse, scene: OwnScene, ticked: readonly string[], when: SubHit["when"][], groups: readonly string[] = []): { riders: Rider[]; why: string[] } {
  const riders: Rider[] = [];
  const why: string[] = [];
  if (s?.parts) {
    // Each class's in turn, with what the one before it left.
    let now = purse;
    for (const p of s.parts) {
      const mine = ridersOf(p, now, scene, ticked, when, [...groups, ...riders.flatMap((r) => r.x.group ?? [])]);
      const left = { ...now.left };
      for (const r of mine.riders) if (r.cost) left[r.cost.id] = (left[r.cost.id] ?? 0) - r.cost.by;
      now = { ...now, left, ...(mine.riders.some((r) => r.spared) ? { spared: true } : {}) };
      riders.push(...mine.riders.map((r) => ({ ...r, from: p })));
      why.push(...mine.why);
    }
    return { riders, why };
  }
  if (!s || !ownOf(s)) return { riders, why };
  const taken = new Set(groups);
  const left = { ...purse.left };
  let spared = purse.spared;
  for (const { x } of gather(s, (f) => f.hits)) {
    const id = `${OWN}${x.id}`;
    const tick = ticked.find((t) => t.split(":")[0] === id);
    if (!tick || !when.includes(x.when) || (x.crit && scene.crit === false)) continue;
    if (!fits(s, purse, x, scene)) {
      why.push(`${x.name} was left out: ${had(s, x, scene.used) ? "it is once a turn, and this turn has had it" : "it does not go with this attack"}.`);
      continue;
    }
    if (x.group && taken.has(x.group)) {
      why.push(`${x.name} was left out: only one of them goes with an attack.`);
      continue;
    }
    const now = { left, on: purse.on, ...(spared ? { spared } : {}) };
    const paid = payFor(s, now, x.cost, x.roll !== undefined);
    if (!pays(now, paid)) {
      why.push(`${x.name} was left out: there is nothing left to pay for it.`);
      continue;
    }
    if (paid.cost) left[paid.cost.id] = (left[paid.cost.id] ?? 0) - paid.cost.by;
    if (paid.spared) spared = true;
    if (x.group) taken.add(x.group);
    const kinds = x.kinds ?? [];
    riders.push({ id, name: x.name, x, ...(paid.cost ? { cost: paid.cost } : {}), ...(paid.spared ? { spared: true as const } : {}), ...(x.roll ? { dice: partOf(s, x.roll, paid.sides) } : {}), kind: kinds.find((k) => k === tick.split(":")[1]) ?? kinds[0] ?? "" });
  }
  return { riders, why };
}

/** The damage a rider adds to a hit, of the attack's own type unless it has one. */
export const riderDamage = (r: Rider, own: DamageType | ""): DamagePart[] => (r.dice && !r.x.second ? [{ ...r.dice, kind: r.kind || own }] : []);
export const diceShape = shape;

/** Whether a tick is a blow made at once, outside their own attacks. */
export const isAnswer = (when: SubHit["when"]): boolean => when === "riposte" || when === "answer";
/** Whether someone can strike back at whoever just missed them, and has what it takes. */
export const strikesBack = (s: ClassState | null, purse: Purse): boolean => ownTicks(s, purse, { how: "melee", bare: false }).some((t) => t.when === "riposte");

// ---- with a check -------------------------------------------------------------------------------------

export interface OwnCheckTick {
  id: string;
  name: string;
  says: string;
}

const checksOf = (s: Of, purse: Purse, for_: { skill?: string; initiative?: boolean }): { x: SubCheck; paid: Paid }[] =>
  gather(s, (f) => f.checks)
    .filter(({ x }) => there(s, purse.on, x) && (for_.initiative ? x.initiative === true : x.skills.includes(for_.skill as SkillId)))
    .map(({ x }) => ({ x, paid: payFor(s, purse, x.cost, true) }))
    .filter(({ paid }) => pays(purse, paid));

/** What of the subclass can be added to a check with a skill, or to Initiative. */
export function ownChecks(s: ClassState | null, purse: Purse, for_: { skill?: string; initiative?: boolean }): OwnCheckTick[] {
  if (s?.parts) return s.parts.flatMap((p) => ownChecks(p, purse, for_));
  if (!s || !ownOf(s)) return [];
  return checksOf(s, purse, for_).map(({ x, paid }) => ({ id: `${OWN}${x.id}`, name: x.name, says: `${x.says}${paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : ""}` }));
}

/** What was kept ready for Initiative, by its tick, or nothing. */
export const readied = (on: readonly string[]): string | undefined => {
  const id = on.find((x) => x.startsWith(READY));
  return id && `${OWN}${id.slice(READY.length)}`;
};

/** The one that was asked for, and what it takes. */
export function ownCheck(s: ClassState | null, purse: Purse, for_: { skill?: string; initiative?: boolean }, id: string): { id: string; name: string; cost?: { id: string; by: number }; spared?: true; dice: { count: number; sides: number; plus: number } } | null {
  if (s?.parts) return firstOf(s.parts, (p) => ownCheck(p, purse, for_, id) ?? undefined) ?? null;
  if (!s || !ownOf(s)) return null;
  const found = checksOf(s, purse, for_).find(({ x }) => `${OWN}${x.id}` === id);
  if (!found) return null;
  const { x, paid } = found;
  return { id, name: x.name, ...(paid.cost ? { cost: paid.cost } : {}), ...(paid.spared ? { spared: true as const } : {}), dice: partOf(s, x.roll, paid.sides) };
}

// ---- on a line of the story ------------------------------------------------------------------------------

/** What of a subclass went with an attack or a check, as the line keeps it. What is left is read back from `spent`. */
export interface OwnDone {
  personId: number;
  who: string;
  spent: { id: string; by: number }[];
  /** Something switched off by it: what was kept ready for Initiative. */
  off?: string;
  /** Something it began: a ward that was made. */
  on?: string;
  /** The free die of the turn was the one that was rolled. */
  spared?: true;
  done: { id: string; name: string; says: string; save?: { ability: string; dc: number; dice: number[]; bonus: number; success: boolean } }[];
}

export const skillName = (id: string): string => SKILLS.find((x) => x.id === id)?.name ?? id;

/** The uses of theirs that answer a blow, by id, and whether each takes a Reaction of theirs. */
export const ownAnswerUses = (s: Of | null | undefined): { id: string; reaction: boolean }[] =>
  s?.parts ? s.parts.flatMap((p) => ownAnswerUses(p)) : s && ownOf(s) ? gather(s, (f) => f.uses).flatMap(({ x }) => (x.answers ? [{ id: `${OWN}${x.id}`, reaction: x.takes === "reaction" }] : [])) : [];

/** Whether a use of the subclass answers the blow that has just landed: it can be pressed by whoever that blow brought down, as the damage is not yet taken when it is used. */
export const ownAnswers = (s: Of | null | undefined, action: string): boolean => s?.parts ? s.parts.some((p) => ownAnswers(p, action)) : !!s && !!ownOf(s) && gather(s, (f) => f.uses).some(({ x }) => `${OWN}${x.id}` === action && x.answers !== undefined);
