// Armor and weapons eaten away by what touches them (docs/rulebook.md R226).
//
// monsters-a-z/gray-ooze, Pseudopod: "Nonmagical armor worn by the target takes a −1 penalty to the AC it offers. The
// armor is destroyed if the penalty reduces its AC to 10. The penalty can be removed by casting the Mending spell on the
// armor." Its Corrosive Form does the same to what strikes it: "Any nonmagical weapon takes a cumulative −1 penalty to
// attack rolls immediately after dealing damage to the ooze and coming into contact with it. The weapon is destroyed if
// the penalty reaches −5."
//
// Nothing of it is written on a sheet. A line of the story leaves it on whoever wears or wields the thing, as it leaves
// anything else that lasts, and the sheet they play by is their own with that much taken off it (`eatenAway`): Undo puts
// it back, and another story of the same world has the armor whole. No rest mends it and no new scene.

import { armorClassOf, armorNamed, eatenTo, holdsOut, type Worn } from "./rulebook-armor.ts";
import type { Attack } from "./rulebook-attack.ts";
import { metalOf } from "./rulebook-heat-metal.ts";
import type { Given, Lift } from "./rulebook-lasting.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import { keyOfClass, partsOf } from "./rulebook-multi.ts";
import type { Sheet } from "./rulebook-play.ts";
import { isMagic } from "./rulebook-spell-weapons.ts";

/** The things of somebody's that are eaten away, and how far: by the name the book has for each. */
export interface Eaten {
  thing: string;
  by: number;
  /** Nothing is left of it, and no spell mends what is not there. */
  gone: boolean;
}

/** What of somebody's is eaten away now, in the order it began. `another`: whether they have come by another of its kind, which is whole. */
export function eatenOf(on: readonly Given[], personId: number, another: (thing: string) => boolean = () => false): Eaten[] {
  const out: Eaten[] = [];
  for (const g of on) {
    if (g.what !== "eaten" || g.personId !== personId || !g.word) continue;
    const { by, gone } = eatenTo(g.word, g.amount ?? 0);
    if (by > 0 && !(gone && another(g.word))) out.push({ thing: g.word, by, gone });
  }
  return out;
}

/** The weapon an attack is made with, where acid and rust can have it: one of the book's, and no magic one. `honed`: it is a magic weapon for now (Magic Weapon). */
export const eatable = (attack: Pick<Attack, "name">, honed = false): string | undefined => (honed || isMagic(attack) ? undefined : weaponOf(attack)?.name);

/** What of theirs a Rust Monster can be at: "one nonmagical metal object—armor or a weapon" (monsters-a-z/rust-monster). */
export const rustable = (sheet: Pick<Sheet, "attacks" | "worn">, honed: (attack: Attack) => boolean = () => false): string[] =>
  metalOf({ attacks: (sheet.attacks ?? []).filter((a) => eatable(a, honed(a)) !== undefined), ...(sheet.worn ? { worn: sheet.worn } : {}) });

/** The sheet somebody plays by while some of what they wear and wield is eaten away. */
export function eatenAway(sheet: Sheet, eaten: readonly Eaten[]): Sheet {
  let out = sheet;
  for (const e of eaten) {
    const armor = armorNamed(e.thing);
    if (armor) {
      if (!out.vitals || armorNamed(out.worn?.armor ?? "")?.name !== armor.name) continue;
      const bare: Worn = { armor: "", shield: out.worn!.shield };
      // With the armor gone they have what they would have without it: the sheet's own number, less what the armor made of it.
      const draconic = (out.character ? partsOf(out.character) : []).some((p) => p.choices?.subclass === true && p.level >= 3 && keyOfClass(p.cls) === "sorcerer");
      const without = armorClassOf(out, bare, { draconic }).ac;
      const ac = e.gone ? Math.min(out.vitals.ac, without) : out.vitals.ac - e.by;
      out = { ...out, vitals: { ...out.vitals, ac: Math.max(1, ac) }, ...(e.gone ? { worn: bare } : {}) };
      continue;
    }
    if (!out.attacks) continue;
    const its = (a: Attack): boolean => eatable(a) === e.thing;
    out = { ...out, attacks: e.gone ? out.attacks.filter((a) => !its(a)) : out.attacks.map((a) => (its(a) ? { ...a, bonus: a.bonus - e.by } : a)) };
  }
  return out;
}

// ---- what leaves it ----------------------------------------------------------------------------

/** One more off a thing of theirs, as a line leaves it. */
const bites = (who: { id: number; name: string }, by: number, source: string, thing: string): Given => ({ what: "eaten", personId: who.id, who: who.name, by, source, until: "fight", word: thing, amount: -1 });

/** What it comes to, for the line that says so. `now`: how much of it is eaten with this. */
export function eatenSays(who: string, thing: string, now: number): string {
  const armor = armorNamed(thing) !== undefined;
  if (now >= holdsOut(thing)) return `${who}'s ${thing} falls apart: nothing is left of it.`;
  return `${who}'s ${thing} is eaten away, ${now} off ${armor ? "the Armor Class it gives" : "its attack rolls"} until it is mended.`;
}

/** What acid or rust does to one thing of somebody's: the sentence for it, and what the line leaves on them. */
export function bitten(who: { id: number; name: string }, thing: string, on: readonly Given[], by: number, source: string): { says: string; given: Given; gone: boolean } {
  const had = eatenOf(on, who.id).find((e) => e.thing === thing);
  const now = (had && !had.gone ? had.by : 0) + 1;
  return { says: eatenSays(who.name, thing, now), given: bites(who, by, source, thing), gone: now >= holdsOut(thing) };
}

// ---- what puts it right ------------------------------------------------------------------------

/** "The penalty can be removed by casting the Mending spell on the armor", and "on the weapon" (monsters-a-z/black-pudding). */
export const MENDING = "Mending";
export const MENDING_KEEPS =
  "Cast on somebody whose armor or weapon is eaten away by acid or rust, it makes one of those things whole again: their armor first, and otherwise the weapon that is the worst off. What is destroyed cannot be mended. Name nobody to mend something else, which is for the story to tell.";

export const nothingToMend = (who: string): string => `Nothing ${who} wears or wields is eaten away. What else is made whole is for the story to tell.`;

/** What one casting makes whole on somebody: one thing, since the spell repairs one. Nothing for somebody with nothing to mend. */
export function madeWhole(who: { id: number; name: string }, on: readonly Given[]): { lifts: Lift[]; gives: Given[]; says: string } | undefined {
  const left = eatenOf(on, who.id).filter((e) => !e.gone);
  const thing = (left.find((e) => armorNamed(e.thing)) ?? left.toSorted((a, b) => b.by - a.by)[0])?.thing;
  const was = on.find((g) => g.what === "eaten" && g.personId === who.id && g.word === thing);
  if (!thing || !was) return undefined;
  // What was had of the ones before this one stays had.
  const before = -(was.amount ?? 0) - eatenTo(thing, was.amount ?? 0).by;
  const { gone: _, ...kept } = was;
  return { lifts: [{ personId: who.id, what: "eaten", word: thing }], gives: before > 0 ? [{ ...kept, amount: -before }] : [], says: `${who.name}'s ${thing} is whole again.` };
}

/** The name of the trait that does it to what strikes an ooze. */
export const CORROSIVE = "Corrosive Form";

/** "Nonmagical ammunition is destroyed immediately after hitting the ooze and dealing any damage." (monsters-a-z/gray-ooze) */
export const shotGoneSays = (it: string): string => `What was shot at ${it} is eaten away in it, and there is nothing to find again.`;

/** What whoever hit it by hand has coming: "takes 4 (1d8) Acid damage" (monsters-a-z/black-pudding). */
export const stings = (who: { id: number; name: string }, by: number): Given => ({ what: "stung", personId: who.id, who: who.name, by, source: CORROSIVE, until: "turn", dice: { count: 1, sides: 8, plus: 0 }, kinds: ["Acid"] });
export const touchSays = (who: string, it: string): string => `${who} hit ${it} by hand, and it burns whoever does.`;
