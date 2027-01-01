// A subclass of the world's own on a character's sheet: what it lets them choose, and what it puts on the sheet as it is
// played. Like what a species gives (rulebook-played.ts), none of it is written into the sheet that is kept, so taking
// another subclass, or none, leaves nothing of the first behind.

import { clad } from "./rulebook-armor.ts";
import { ATTACKS_MOST, type Attack } from "./rulebook-attack.ts";
import { INITIATIVE_HIGH, HP_HIGH, SPEED_HIGH, vitalsOf } from "./rulebook-full.ts";
import { ABILITIES, SKILLS, TOOLS, abilityModifier, type Sheet, type SkillId } from "./rulebook-play.ts";
import { FEATURES, type FeatureId } from "./rulebook-features.ts";
import { MASTERY_WORDS } from "./rulebook-picks.ts";
import { slotsFor, slotsOfAll, type Casting, type SheetSpell } from "./rulebook-spells.ts";
import { featFeatures } from "./rulebook-featlist.ts";
import { isMulti, partsOf, slotLevel, totalLevel } from "./rulebook-multi.ts";
import { classKeyOf } from "./rulebook-classkeys.ts";
import { numOf, type NumState, type OwnSubclass, type SubGift } from "./rulebook-subclass.ts";

export interface PathAsk {
  id: string;
  /** The feature that asks. */
  feature: string;
  says: string;
  count: number;
  options: { id: string; name: string; does: string }[];
}

type Numbers = Pick<Sheet, "scores" | "proficiency" | "character">;
const stateOf = (sheet: Numbers): NumState => ({ level: sheet.character?.level ?? 1, proficiency: sheet.proficiency, scores: sheet.scores });
const spellId = (name: string): string => name.toLowerCase();
/** The highest spell level a third of a full caster's slots reach. */
export const thirdSlots = (level: number): number[] => slotsFor("wizard", Math.ceil(level / 3))!.slots;

/** Everything the subclass asks of someone at their level. Without `spells` a spell is asked for with no options to choose from. */
export function pathAsks(own: OwnSubclass, sheet: Numbers, book: { spells?: readonly { name: string; level: number; school: string; classes: readonly string[] }[] } = {}): PathAsk[] {
  const n = stateOf(sheet);
  if (n.level < 3) return [];
  const out: PathAsk[] = [];
  own.features.forEach((f, i) => {
    if (f.level > n.level) return;
    for (const p of f.picks ?? []) out.push({ id: p.id, feature: f.name, says: p.says, count: numOf(p.count, n), options: p.options });
    const { skills, tools } = f.gives ?? {};
    if (skills) out.push({ id: `skills-${i}`, feature: f.name, says: "Proficiency in a skill.", count: skills.count, options: SKILLS.filter((s) => !skills.from || skills.from.includes(s.id)).map((s) => ({ id: s.id, name: s.name, does: "" })) });
    if (tools) out.push({ id: `tools-${i}`, feature: f.name, says: "Proficiency with a tool.", count: tools.count, options: TOOLS.filter((t) => !tools.from || tools.from.includes(t.id)).map((t) => ({ id: t.id, name: t.name, does: "" })) });
  });
  const c = own.casting;
  if (c) {
    const top = thirdSlots(n.level).reduce((most, count, i) => (count > 0 ? i + 1 : most), 0);
    const given = (c.with ?? []).map(spellId);
    const list = (fits: (level: number) => boolean): PathAsk["options"] =>
      (book.spells ?? []).filter((s) => fits(s.level) && s.classes.some((x) => x.toLowerCase() === c.list) && !given.includes(spellId(s.name))).map((s) => ({ id: s.name, name: s.name, does: s.level === 0 ? s.school : `Level ${s.level}, ${s.school}` }));
    out.push({ id: "cantrips", feature: "Spellcasting", says: "Cantrips they know.", count: numOf(c.cantrips, n), options: list((l) => l === 0) });
    out.push({ id: "spells", feature: "Spellcasting", says: `Spells they have prepared, of level ${top} or lower.`, count: numOf(c.spells, n), options: list((l) => l > 0 && l <= top) });
  }
  return out.filter((a) => a.count > 0);
}

/** The choices that stand: what the subclass offers, and no more of it than the level allows. Without the book its spells are taken as they are. */
export function heldPicks(own: OwnSubclass, sheet: Numbers, picks: Readonly<Record<string, readonly string[]>>, book: Parameters<typeof pathAsks>[2] = {}): Record<string, string[]> {
  return Object.fromEntries(
    pathAsks(own, sheet, book)
      .map((a) => [a.id, (picks[a.id] ?? []).filter((x) => (!book.spells && (a.id === "cantrips" || a.id === "spells")) || a.options.some((o) => o.id === x)).slice(0, a.count)] as const)
      .filter(([, list]) => list.length > 0),
  );
}

/** What is still to choose, in words. */
export const pathOpen = (own: OwnSubclass, sheet: Numbers): string[] => {
  const picks = sheet.character?.path?.picks ?? {};
  return pathAsks(own, sheet)
    .filter((a) => (picks[a.id] ?? []).length < a.count)
    .map((a) => `${a.feature}: ${a.count - (picks[a.id] ?? []).length} more`);
};

/** An attack a subclass or a feat gives, with their own numbers in it. */
function strikeOf(x: NonNullable<SubGift["strikes"]>[number], sheet: Numbers, n = stateOf(sheet)): Attack {
  const mod = Math.max(...x.mod.map((a) => abilityModifier(sheet.scores[a])));
  return { name: x.name, reach: x.reach, span: x.span, bonus: mod + sheet.proficiency, damage: [{ count: numOf(x.dice.count, n), sides: numOf(x.dice.sides, n), plus: numOf(x.dice.plus, n) + (x.bare ? 0 : mod), kind: x.kind }], rider: [x.says ?? "", x.mastery ? `Mastery, ${x.mastery}: ${MASTERY_WORDS[x.mastery] ?? ""}`.trim() : ""].filter(Boolean).join(" ") };
}

/** What the features of their feats give, at their level: one of the world's own from their background, and those taken with levels. */
const groundGives = (sheet: Pick<Sheet, "character">): SubGift[] => (sheet.character ? featFeatures(sheet.character) : []).flatMap((f) => (f.gives && f.level <= totalLevel(sheet.character) ? [f.gives] : []));
/** What a number of a feat goes by: the character's level. */
const groundState = (sheet: Numbers): NumState => ({ ...stateOf(sheet), level: sheet.character ? totalLevel(sheet.character) : 1 });

/** The attacks a feat of the world's own gives. */
export const groundStrikes = (sheet: Pick<Sheet, "scores" | "proficiency"> & Partial<Pick<Sheet, "character">>): Attack[] =>
  groundGives(sheet).flatMap((g) => g.strikes ?? []).map((x) => strikeOf(x, sheet as Numbers, groundState(sheet as Numbers)));

/**
 * The sheet with what a background's feat of the world's own gives worked into it. What it has them choose is added where
 * the other feats' choices are (rulebook-played.ts), and a better Unarmed Strike where everyone's is made (rulebook-attack.ts).
 */
export function withGround(sheet: Sheet, full: boolean): Sheet {
  const gives = groundGives(sheet);
  if (gives.length === 0) return sheet;
  const n = groundState(sheet);
  const saves = new Set([...sheet.saves, ...gives.flatMap((g) => g.saves ?? [])]);
  const out: Sheet = { ...sheet, saves: ABILITIES.filter((a) => saves.has(a)) };
  if (!full) return out;
  const ticks = new Set<string>([...(sheet.features ?? []), ...gives.flatMap((g) => g.features ?? [])]);
  if (ticks.size > (sheet.features ?? []).length) out.features = FEATURES.filter((f) => ticks.has(f.id)).map((f) => f.id as FeatureId);
  const v = vitalsOf(sheet);
  const add = (get: (g: SubGift) => number): number => gives.reduce((t, g) => t + get(g), 0);
  out.vitals = {
    ...v,
    hpMax: Math.min(HP_HIGH, v.hpMax + add((g) => numOf(g.hp, n))),
    speed: Math.min(SPEED_HIGH, v.speed + add((g) => numOf(g.speed, n))),
    initiative: Math.min(INITIATIVE_HIGH, v.initiative + add((g) => numOf(g.initiative, n))),
    resist: [...new Set([...v.resist, ...gives.flatMap((g) => g.resist ?? [])])],
  };
  const strikes = groundStrikes(sheet).filter((s) => s.name.toLowerCase() !== "unarmed strike");
  if (strikes.length > 0) out.attacks = [...(sheet.attacks ?? []).filter((a) => !strikes.some((s) => s.name.toLowerCase() === a.name.toLowerCase())), ...strikes].slice(-ATTACKS_MOST);
  return out;
}

/** The sheet with what the subclass gives worked into it: of somebody with more than one class, the one of each. */
export function withPath(sheet: Sheet, full: boolean): Sheet {
  const c = sheet.character;
  if (!c || !isMulti(c)) return pathOn(sheet, full);
  const mine = partsOf(c).filter((p) => p.own && p.level >= 3);
  if (mine.length === 0) return sheet;
  const out = mine.reduce((s, p) => pathOn({ ...s, character: p }, full), sheet);
  if (out.casting && mine.some((p) => p.own!.casting)) {
    // Its slots come onto the same table as any other class's with the Spellcasting feature.
    const now = slotLevel(c, true) > 0 ? slotsOfAll(c, true).slots : thirdSlots(mine.find((p) => p.own!.casting)!.level);
    const was = slotsOfAll(c).slots;
    const has = sheet.casting?.slots ?? was;
    out.casting = { ...out.casting, slots: now.map((n, i) => Math.max(0, (has[i] ?? 0) + n - (was[i] ?? 0))) };
  }
  return { ...out, character: c };
}
function pathOn(sheet: Sheet, full: boolean): Sheet {
  const c = sheet.character;
  const own = c?.own;
  if (!c || !own || c.level < 3) return sheet;
  const n = stateOf(sheet);
  const picks = heldPicks(own, sheet, c.path?.picks ?? {});
  const features = own.features.filter((f) => f.level <= c.level);
  const gives = features.flatMap((f) => (f.gives ? [f.gives] : []));
  const chosen = (kind: string): string[] => Object.entries(picks).flatMap(([id, list]) => (id.startsWith(`${kind}-`) ? list : []));
  const out: Sheet = { ...sheet };

  const skills = new Set<string>([...sheet.skills, ...chosen("skills")]);
  out.skills = SKILLS.map((s) => s.id).filter((id): id is SkillId => skills.has(id));
  const tools = new Set<string>([...sheet.tools, ...chosen("tools")]);
  out.tools = TOOLS.map((t) => t.id).filter((id) => tools.has(id));
  const saves = new Set([...sheet.saves, ...gives.flatMap((g) => g.saves ?? [])]);
  out.saves = ABILITIES.filter((a) => saves.has(a));
  const ticks = new Set<string>([...(sheet.features ?? []), ...gives.flatMap((g) => g.features ?? [])]);
  const known = FEATURES.filter((f) => ticks.has(f.id) && (full || !(f as { full?: boolean }).full)).map((f) => f.id as FeatureId);
  if (known.length > 0) out.features = known;
  if (!full) return out;

  const v = vitalsOf(sheet);
  const add = (get: (g: (typeof gives)[number]) => number): number => gives.reduce((t, g) => t + get(g), 0);
  const covered = clad(sheet);
  const bare = Math.max(0, ...gives.map((g) => (g.unarmored && !covered ? 10 + g.unarmored.reduce((t, a) => t + abilityModifier(sheet.scores[a]), 0) : 0)));
  out.vitals = {
    ...v,
    ac: Math.max(v.ac, bare),
    hpMax: Math.min(HP_HIGH, v.hpMax + add((g) => numOf(g.hp, n))),
    speed: Math.min(SPEED_HIGH, v.speed + add((g) => numOf(g.speed, n))),
    initiative: Math.min(INITIATIVE_HIGH, v.initiative + add((g) => numOf(g.initiative, n))),
    resist: [...new Set([...v.resist, ...gives.flatMap((g) => g.resist ?? [])])],
  };

  const strikes = gives.flatMap((g) => g.strikes ?? []).filter((x) => !(x.unclad && covered)).map((x) => strikeOf(x, sheet));
  if (strikes.length > 0) out.attacks = [...(sheet.attacks ?? []).filter((a) => !strikes.some((s) => s.name.toLowerCase() === a.name.toLowerCase())), ...strikes].slice(-ATTACKS_MOST);

  const always = gives.flatMap((g) => (g.spells ?? []).filter(([from]) => from <= c.level).flatMap(([, names]) => names));
  const cast = own.casting;
  const mine = cast ? [...(cast.with ?? []), ...(picks.cantrips ?? []), ...(picks.spells ?? [])] : [];
  if (always.length + mine.length > 0 || cast) {
    const ability = cast?.ability ?? sheet.casting?.ability;
    if (ability) {
      const base: Casting = sheet.casting ?? { ability, level: totalLevel(c), slots: cast ? thirdSlots(c.level) : Array.from({ length: 9 }, () => 0), pact: null, dc: null, attack: null, spells: [] };
      const spells: SheetSpell[] = [...base.spells];
      // Which class casts it, where there is more than one (rulebook-played.ts).
      const key = classKeyOf(c.cls);
      const of = c.total !== undefined && key ? { of: [key] } : {};
      for (const name of [...always, ...mine]) if (!spells.some((s) => s.name.toLowerCase() === name.toLowerCase())) spells.push({ name, per: 0, asLevel: 0, ...of });
      const free = gives.flatMap((g) => g.free ?? []);
      out.casting = { ...base, spells: spells.map((s) => ({ ...s, ...(s.per === 0 && free.some((f) => f.spell.toLowerCase() === s.name.toLowerCase()) ? { free: Math.max(s.free ?? 0, ...free.filter((f) => f.spell.toLowerCase() === s.name.toLowerCase()).map((f) => numOf(f.times, n))) } : {}) })) };
    }
  }
  return out;
}
