// Somebody who comes with a subclass of the world's own and fights beside whoever has it (docs/rulebook.md R79).
//
// A companion is a person of the world like any other: it is in the scene, it has a sheet, it is hurt and healed. What
// makes it a companion is one line on its sheet, saying whose it is and which of the subclass's it is. Everything else
// on that sheet is worked out from its holder's each time it is read, so it grows with them and nothing has to be typed.

import { ATTACK_RIDER_MOST, type Attack } from "./rulebook-attack.ts";
import { AC_HIGH, HP_HIGH, SPEED_HIGH, type Vitals } from "./rulebook-full.ts";
import { ABILITIES, abilityModifier, plainSheet, type CompanionOf, type Sheet } from "./rulebook-play.ts";
import { ownFeatures } from "./rulebook-subplay.ts";
import { classStateOf, statesOf } from "./rulebook-classes.ts";
import { numOf, type NumState, type SubCompanion } from "./rulebook-subclass.ts";

/** What is kept of it on a sheet, read from outside. */
export function readCompanion(raw: unknown): CompanionOf | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.of !== "number" || !Number.isInteger(r.of) || r.of < 1 || typeof r.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(r.id)) return undefined;
  return { of: r.of, id: r.id, ...(r.trained === true ? { trained: true as const } : {}), ...(r.flyby === true ? { flyby: true as const } : {}) };
}

/** The companions someone's subclass gives them at their level. `holder` is their sheet as it is played. */
export function companionsOf(holder: Sheet): SubCompanion[] {
  const cls = classStateOf(holder);
  return cls ? ownFeatures(cls).flatMap((f) => f.companions ?? []) : [];
}

const within = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

/** A companion's sheet at its holder's level, or nothing when their subclass gives them none of that name. */
export function companionSheet(holder: Sheet, holderId: number, id: string): Sheet | null {
  // By the level in the class whose subclass gives it.
  const whose = statesOf(classStateOf(holder)).find((s) => ownFeatures(s).some((f) => f.companions?.some((x) => x.id === id)));
  const c = companionsOf(holder).find((x) => x.id === id);
  if (!c || !whose) return null;
  const n: NumState = { level: whose.level, proficiency: holder.proficiency, scores: holder.scores };
  const vitals: Vitals = {
    hpMax: within(numOf(c.hp, n), 1, HP_HIGH),
    ac: within(numOf(c.ac, n), 1, AC_HIGH),
    speed: within(numOf(c.speed, n), 0, SPEED_HIGH),
    initiative: abilityModifier(c.scores.dex),
    resist: [],
    immune: [],
    vulnerable: [],
    deathSaves: false,
    ...(c.die ? { hitDice: { count: n.level, die: c.die } } : {}),
  };
  const attacks = c.strikes.map((x): Attack => {
    const mod = Math.max(...x.mod.map((a) => abilityModifier(holder.scores[a])));
    return { name: x.name, reach: x.reach, span: x.span, bonus: mod + holder.proficiency, damage: [{ count: numOf(x.dice.count, n), sides: numOf(x.dice.sides, n), plus: numOf(x.dice.plus, n) + (x.bare ? 0 : mod), kind: x.kind }], rider: (x.says ?? "").slice(0, ATTACK_RIDER_MOST) };
  });
  return {
    ...plainSheet(),
    scores: { ...c.scores },
    proficiency: holder.proficiency,
    ...(c.trained ? { saves: [...ABILITIES] } : {}),
    vitals,
    attacks,
    size: c.size,
    companion: { of: holderId, id, ...(c.trained ? { trained: true as const } : {}), ...(c.flyby ? { flyby: true as const } : {}) },
  };
}
