// Playing by the rule book: a sheet as it is played, with what the character
// chose of their species (src/shared/rulebook-born.ts) and of their feats
// (src/shared/rulebook-feats.ts) worked into it.
//
// A sheet keeps its own numbers and the choice beside them, and the two are
// put together here each time the sheet is read for a roll, a fight or a
// spell. Nothing of it is saved: the page a sheet is changed on gets the sheet
// as it is kept, so changing the choice changes what is played and leaves no
// trace of the old one.

import { bornResists, bornSpells, featSpells, lineageOf, MIND, type Born } from "./rulebook-born.ts";
import { inCoven } from "./rulebook-coven.ts";
import { featFeatures } from "./rulebook-featlist.ts";
import { MASTERY_WORDS } from "./rulebook-picks.ts";
import { masteryWritten, weaponOf } from "./rulebook-mastery.ts";
import { FEATS_FROM, featsPlayed, levelGifts, trainedBy, trainedOf } from "./rulebook-feats.ts";
import { withGround, withPath } from "./rulebook-subpath.ts";
import { isMulti, keyOfClass, partsOf, totalLevel, partOf } from "./rulebook-multi.ts";
import { classKeyOf, kinOf, speedBonus } from "./rulebook-classes.ts";
import { INITIATIVE_HIGH, vitalsOf } from "./rulebook-full.ts";
import { SKILLS, TOOLS, abilityModifier, type Sheet } from "./rulebook-play.ts";
import type { Ability } from "./rulebook.ts";
import { slotsFor, type Casting, type SheetSpell } from "./rulebook-spells.ts";
import { CLASS_KEYS, type ClassKey } from "./rulebook-classkeys.ts";

/** Which of the book's species counts for someone, and what they chose of it. */
export const bornOf = (sheet: Pick<Sheet, "character"> | undefined): { kin?: string; born?: Born } => {
  const c = sheet?.character;
  if (!c) return {};
  const kin = kinOf(c);
  return { ...(kin ? { kin } : {}), ...(c.born ? { born: c.born } : {}) };
};

/** The ability a species' spells are cast with: the one chosen, or while none is, the best of the three it can be. */
export function bornAbility(sheet: Pick<Sheet, "scores">, born: Born | undefined): Ability {
  return born?.ability ?? MIND.reduce((best, a) => (sheet.scores[a] > sheet.scores[best] ? a : best), MIND[0]!);
}

/** The Speed a Wood Elf has: "Your Speed increases to 35 feet." */
const WOOD_SPEED = 35;
const PLAIN_SPEED = 30;

/**
 * "Each spell you prepare is associated with one of your classes, and you use the spellcasting ability of that class when
 * you cast the spell": of somebody with more than one class, each spell on the sheet with its class, and with that class's
 * ability where the sheet's own is another. One added by hand is the class's that chose it, or the first that casts.
 */
export function byClass<S extends Pick<Sheet, "character" | "casting">>(sheet: S): S {
  const c = sheet.character;
  if (!c || !isMulti(c) || !sheet.casting) return sheet;
  const casts = partsOf(c).flatMap((p) => {
    const key = CLASS_KEYS.find((k) => k === keyOfClass(p.cls));
    const ability = key && (slotsFor(key, p.level)?.ability ?? (p.level >= 3 ? p.own?.casting?.ability : undefined));
    return key && ability ? [{ key, ability, chose: [...(p.choices?.cantrips ?? []), ...(p.choices?.spells ?? [])].map((n) => n.toLowerCase()) }] : [];
  });
  if (casts.length === 0) return sheet;
  const { ability: usual } = sheet.casting;
  return {
    ...sheet,
    casting: {
      ...sheet.casting,
      spells: sheet.casting.spells.map((s) => {
        const mine = s.of?.filter((k) => casts.some((x) => x.key === k)) ?? [];
        const of: ClassKey[] = mine.length > 0 ? mine : [(casts.find((x) => x.chose.includes(s.name.toLowerCase())) ?? casts[0]!).key];
        const ability = casts.find((x) => x.key === of[0])!.ability;
        return { ...s, of, ...(!s.ability && ability !== usual ? { ability } : {}) };
      }),
    },
  };
}

/** A sheet as one class of its character has it: that class alone, and the spells that come of it. Somebody of one class is handed back as they are. */
export function sheetAs<S extends Pick<Sheet, "character" | "casting">>(sheet: S, cls: string): S {
  const c = sheet.character;
  const part = c && isMulti(c) ? partOf(c, cls) : undefined;
  if (!part) return sheet;
  const casting = byClass(sheet).casting;
  const key = keyOfClass(cls);
  return { ...sheet, character: part, ...(casting ? { casting: { ...casting, spells: casting.spells.filter((s) => s.of?.some((k) => k === key)) } } : {}) };
}

/** What a hag casts with two others is cast with an ability of its own (docs/rulebook.md R277). */
const withCoven = (sheet: Sheet): Sheet =>
  inCoven(sheet.casting) ? { ...sheet, casting: { ...sheet.casting!, spells: sheet.casting!.spells.map((s) => (s.coven ? { ...s, ability: s.coven } : s)) } } : sheet;

/** The sheet as it is played. `full`: the world keeps Hit Points, attacks and spells. */
export function playedSheet(kept: Sheet, full: boolean): Sheet {
  const sheet = withCoven(byClass(withGround(withPath(kept, full), full)));
  const c = sheet.character;
  const { kin, born } = bornOf(sheet);
  // A Human's own feat and those of a background and an invocation are played alike.
  const feats: Born[] = c ? [...(kin === "human" && born ? [born] : []), ...featsPlayed(c)] : [];
  const gifts = c?.ownFeats && c.ownFeats.length > 0 ? levelGifts(c) : undefined;
  if (!c || (!kin && feats.length === 0 && !gifts)) return sheet;
  const out: Sheet = { ...sheet };

  // feats/feat-descriptions/origin-feats/skilled: "proficiency in any combination of three skills or tools of your choice".
  // What a feat of the world's own has them choose is theirs the same way.
  const more = [...feats.flatMap((f) => trainedOf(f, c.ownFeats)), ...partsOf(c).flatMap((p) => FEATS_FROM.flatMap((from) => trainedBy(p, from)))];
  if (more.length > 0) {
    out.skills = SKILLS.map((s) => s.id).filter((id) => sheet.skills.includes(id) || more.includes(id));
    out.tools = TOOLS.map((t) => t.id).filter((id) => sheet.tools.includes(id) || more.includes(id));
  }
  // A world's own feat can give every skill, and Expertise in one they have: as Expertise needs it, by then or by the same feat.
  if (gifts && featFeatures(c).some((f) => f.gives?.every && f.level <= totalLevel(c))) out.skills = SKILLS.map((s) => s.id);
  const expert = [...(gifts?.expert ?? []).filter((id) => out.skills.some((s) => s === id)), ...(gifts?.deepen ?? []).filter((id) => sheet.skills.some((s) => s === id))];
  if (expert.length > 0) out.expertise = SKILLS.map((s) => s.id).filter((id) => sheet.expertise.includes(id) || expert.includes(id));
  if (!full) return out;

  // The mastery of a kind of weapon they chose is written on their attacks with it, as the steps write a class's.
  if (gifts && gifts.weapons.length > 0 && out.attacks) out.attacks = out.attacks.map((a) => { const w = weaponOf(a); return w && gifts.weapons.includes(w.name) && !masteryWritten(a) ? { ...a, rider: `${a.rider} Mastery, ${w.mastery}: ${MASTERY_WORDS[w.mastery] ?? ""}`.trim() } : a; });

  const v = vitalsOf(sheet);
  const resist = bornResists(kin, born).filter((kind) => !v.resist.includes(kind));
  // A Speed someone set by hand is left alone: only the plain one, with what the class adds, becomes a Wood Elf's.
  const faster = lineageOf(kin, born)?.id === "wood" && [PLAIN_SPEED, PLAIN_SPEED + partsOf(c).reduce((n, p) => n + speedBonus(classKeyOf(p.cls) ?? "", p.level), 0)].includes(v.speed) ? WOOD_SPEED - PLAIN_SPEED : 0;
  // feats/feat-descriptions/origin-feats/alert: "When you roll Initiative, you can add your Proficiency Bonus to the roll."
  const alert = feats.some((f) => f.feat === "alert") && v.initiative < abilityModifier(sheet.scores.dex) + sheet.proficiency ? sheet.proficiency : 0;
  if (resist.length > 0 || faster > 0 || alert > 0) {
    out.vitals = { ...v, resist: [...v.resist, ...resist], speed: v.speed + faster, initiative: Math.min(INITIATIVE_HIGH, v.initiative + alert) };
  }

  const gives = [
    ...bornSpells(kin, born, totalLevel(c), sheet.proficiency).map((g) => ({ ...g, ability: bornAbility(sheet, born) })),
    ...featsPlayed(c).flatMap((f) => featSpells(f).map((g) => ({ ...g, ability: bornAbility(sheet, f) }))),
    ...(gifts?.spells ?? []),
  ];
  if (gives.length > 0) {
    const casting: Casting = sheet.casting ?? { ability: gives[0]!.ability, level: totalLevel(c), slots: Array.from({ length: 9 }, () => 0), pact: null, dc: null, attack: null, spells: [] };
    const spells: SheetSpell[] = [...casting.spells];
    for (const g of gives) {
      const { ability } = g;
      const at = spells.findIndex((s) => s.name.toLowerCase() === g.name.toLowerCase());
      const has = spells[at];
      const better = abilityModifier(sheet.scores[ability]) > abilityModifier(sheet.scores[has?.ability ?? casting.ability]);
      // A spell their class gives them too is one spell with both ways to cast it, by whichever ability is better.
      if (has) spells[at] = { ...has, ...(has.per === 0 && g.free > 0 ? { free: (has.free ?? 0) + g.free } : {}), ...(better ? { ability } : {}) };
      else spells.push({ name: g.name, per: 0, asLevel: 0, ...(g.free > 0 ? { free: g.free } : {}), ability, born: true });
    }
    out.casting = { ...casting, spells };
  }
  return out;
}

/** elf, Trance: "You don't need to sleep, and magic can't put you to sleep." Not in a Beast's form, which keeps no trait of a species. */
export const sleepless = (sheet: Pick<Sheet, "character" | "shape">): boolean => !sheet.shape && bornOf(sheet).kin === "elf";

/**
 * What of a spell on a sheet as it is played comes of the species alone, for a
 * Druid who casts in a Beast's form: `only`, the whole of it, or the castings
 * it gives without a spell slot. What comes of a feat the form keeps, a Human's
 * among them.
 */
export function spellOfSpecies(sheet: Sheet, spell: SheetSpell): { only: boolean; free: number } {
  const { kin, born } = bornOf(sheet);
  if (!kin || kin === "human") return { only: false, free: 0 };
  const given = bornSpells(kin, born, totalLevel(sheet.character), sheet.proficiency).find((g) => g.name.toLowerCase() === spell.name.toLowerCase());
  const taught = sheet.character ? featsPlayed(sheet.character).some((f) => featSpells(f).some((g) => g.name.toLowerCase() === spell.name.toLowerCase())) : false;
  return { only: spell.born === true && !taught, free: given?.free ?? 0 };
}
