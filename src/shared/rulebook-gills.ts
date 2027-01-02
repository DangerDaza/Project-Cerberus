// What Alter Self has somebody strike with, and who swims and breathes under water by a spell or by what they chose
// (docs/rulebook.md R284, R285).
//
// Pure rules, held against the book's sentences by tests/unit/rulebook-alter.test.ts.

import { ALTER_SELF, AQUATIC, GROWTHS, alteredOf } from "./rulebook-alter.ts";
import { UNARMED, type Attack } from "./rulebook-attack.ts";
import { classStateOf, levelIn } from "./rulebook-classes.ts";
import type { Given } from "./rulebook-lasting.ts";
import { abilityModifier, type Sheet } from "./rulebook-play.ts";
import { abilityFor } from "./rulebook-spells.ts";
import { unboundOf } from "./rulebook-wards.ts";

/**
 * Their sheet with what they grew. "When you use your Unarmed Strike to deal damage with that new growth, it deals 1d6
 * damage of the type in parentheses instead of dealing the normal damage for your Unarmed Strike, and you use your
 * spellcasting ability modifier for the attack and damage rolls rather than using Strength."
 */
export function grown(sheet: Sheet, on: readonly Given[], personId: number): Sheet {
  const kind = GROWTHS[alteredOf(on, personId)?.word ?? ""];
  const ability = kind && abilityFor(sheet, ALTER_SELF);
  if (!kind || !ability) return sheet;
  const by = abilityModifier(sheet.scores[ability]);
  const strike: Attack = { name: UNARMED, reach: "melee", span: "reach 5 ft.", bonus: by + sheet.proficiency, damage: [{ count: 1, sides: 6, plus: by, kind }], rider: "" };
  return { ...sheet, attacks: [...(sheet.attacks ?? []).filter((a) => a.name.toLowerCase() !== UNARMED.toLowerCase()), strike] };
}

// ---- who swims, and who breathes water -----------------------------------------------------------------

const DEPTHS = "gift-of-the-depths";
const hasGift = (sheet: Sheet): boolean => classStateOf(sheet)?.picks?.invocations?.includes(DEPTHS) === true;

/**
 * Whether somebody has "a Swim Speed equal to your Speed": a Ranger from level 6 (Roving), a Warlock with Gift of the
 * Depths, and whoever has Alter Self's gills or Freedom of Movement on them.
 */
export const swimsAsWalks = (sheet: Sheet, on: readonly Given[], personId: number): boolean =>
  alteredOf(on, personId)?.word === AQUATIC || unboundOf(on, personId) !== undefined || (sheet.character !== undefined && (levelIn(classStateOf(sheet), "ranger") >= 6 || hasGift(sheet)));

/** Whether somebody breathes under water by a spell or by what they chose: what their stat block says is beside it. */
export const breathesBy = (sheet: Sheet, on: readonly Given[], personId: number): boolean =>
  alteredOf(on, personId)?.word === AQUATIC || on.some((g) => (g.what === "breathes" || g.curse?.dries !== undefined) && g.personId === personId) || (sheet.character !== undefined && hasGift(sheet));
