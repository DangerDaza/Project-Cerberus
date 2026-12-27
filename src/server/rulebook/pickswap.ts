// When the choices a class has someone make may change, for a sheet of a world (docs/rulebook.md R85). The rules are
// in src/shared/rulebook-pick-swap.ts; this adds the rule book, which says what a sheet is asked and what each answer
// is called.

import type { SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import type { Character } from "../../shared/rulebook-levels.ts";
import { INVOCATIONS, classPicks, type Picks } from "../../shared/rulebook-picks.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { pickHold, pickSwapProblem, pickTimes, type PickAsked, type PickHold, type Rested } from "../../shared/rulebook-pick-swap.ts";
import { pathHold, pathSaved, pathSwapProblem, type PathHold } from "../../shared/rulebook-path-swap.ts";
import { srd } from "./library.ts";

const picksOf = (c: Character | null | undefined): Picks => c?.choices?.picks ?? {};
/** Each invocation that asks for another, with the one it asks for. */
const LEANS: Readonly<Record<string, string>> = Object.fromEntries(INVOCATIONS.flatMap((i) => (i.needs ? [[i.id, i.needs]] : [])));

/** The questions a character is asked as they stand, each with its options' names. */
export function askedOf(c: Character): PickAsked[] {
  const book = srd();
  const spells = book.ofKind("spell") as SpellEntry[];
  const weapons = book.ofKind("weapon") as WeaponEntry[];
  // Who is proficient with what and which skills they have only change which options can be ticked, not which are asked.
  const list = classPicks({ cls: c.cls, level: c.level, sub: c.choices?.subclass ?? false, picks: picksOf(c), proficient: () => true, skills: [], ...(c.own ? { own: c.own } : {}) }, { weapons, spells });
  return list
    .filter((p) => p.id !== "masteries")
    .map((p) => ({ id: p.id, feature: p.feature, names: Object.fromEntries(p.options.map((o) => [o.id, o.name])), ...(p.id === "invocations" ? { needs: LEANS } : {}) }));
}

/** Why the class choices of a saved character cannot become those of the sheet sent, or nothing when they can. */
export function pickProblem(saved: Character, next: Character, rested: Rested): string {
  return pickSwapProblem({ cls: saved.cls, from: saved.level, to: next.level, saved: picksOf(saved), next: picksOf(next), asked: askedOf(next), rested, at: saved.pickedAt });
}

/** When each choice that goes by a rest last changed, for the sheet to keep. `saved` is left out for someone made anew or of another class. */
export function pickedAt(saved: Character | undefined, next: Character, now: string): Record<string, string> {
  return pickTimes(next.cls, saved ? picksOf(saved) : undefined, picksOf(next), askedOf(next), saved?.pickedAt, now);
}

/** The same for a subclass of the world's own that is saved, and what it had them choose (docs/rulebook.md R80). */
export function pathProblem(saved: Sheet, next: Sheet, rested: Rested): string {
  const was = pathSaved(saved);
  return was ? pathSwapProblem(was, next, rested, { spells: srd().ofKind("spell") as SpellEntry[] }) : "";
}

/** The hold on each person's subclass of the world's own. */
export function pathHolds(sheets: Readonly<Record<number, Sheet>>, long: Readonly<Record<number, string>>, any: Readonly<Record<number, string>>): Record<number, PathHold> {
  const out: Record<number, PathHold> = {};
  for (const [key, sheet] of Object.entries(sheets)) {
    const was = pathSaved(sheet);
    if (was) out[Number(key)] = pathHold(was, { long: long[Number(key)], any: any[Number(key)] });
  }
  return out;
}

/** The hold on each person's class choices, for the page that changes sheets. */
export function pickHolds(sheets: Readonly<Record<number, Sheet>>, long: Readonly<Record<number, string>>, any: Readonly<Record<number, string>>): Record<number, PickHold> {
  const out: Record<number, PickHold> = {};
  for (const [key, sheet] of Object.entries(sheets)) {
    const c = sheet.character;
    if (!c?.choices) continue;
    const id = Number(key);
    const hold = pickHold(c.cls, picksOf(c), askedOf(c).map((a) => a.id), { long: long[id], any: any[id] }, c.pickedAt);
    if (hold) out[id] = hold;
  }
  return out;
}
