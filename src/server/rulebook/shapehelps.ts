// What somebody the app plays makes of Polymorph and True Polymorph (docs/rulebook.md R290): a friend becomes the
// mightiest thing the spell allows them, with its Temporary Hit Points between them and the next blows, or the worst of
// several enemies becomes something that harms nobody and is then let be.

import { creatureNamed } from "./creatures.ts";
import { mightOfSheet, type Knows } from "./helps.ts";
import { shapesOf } from "./reshape.ts";
import { spares } from "./spellhelps.ts";
import { isSunk } from "./water.ts";
import { reshapedOf, shapeLimit, shaperOf, type Shaper, type ShapeForm } from "../../shared/rulebook-polymorph.ts";

/** Something that gets about on land as well as somebody on two legs, or nearly. */
const WALKS = 20;
/** How many of the mightiest are weighed: the rest have less of everything. */
const WEIGHED = 12;

const formsFor = (k: Knows, shaper: Shaper, x: number): ShapeForm[] => {
  const most = shapeLimit(shaper, k.sheet(x));
  return shapesOf(shaper).filter((s) => s.value <= most).flatMap((s) => creatureNamed(s.name) ?? []).filter((f) => (f.sheet.vitals?.speed ?? 0) >= WALKS);
};

/** The shape that does most for a friend, and what it is worth over these rounds. */
export function mightyShape(k: Knows, spell: string, x: number, lasts: number): { form: string; worth: number } | undefined {
  const shaper = shaperOf(spell);
  const w = k.weigh(x);
  if (!shaper || w.hp <= 0 || reshapedOf(k.lasting, x) || isSunk(k.world, k.storyId, x)) return undefined;
  const now = mightOfSheet(k.sheet(x));
  const temp = k.standing(x).temp;
  return formsFor(k, shaper, x).slice(0, WEIGHED)
    .map((f) => ({ form: f.name, worth: spares(w, Math.max(0, f.sheet.vitals!.hpMax - temp)) + (mightOfSheet(f.sheet) - now) * lasts }))
    .reduce<{ form: string; worth: number } | undefined>((best, one) => (one.worth > (best?.worth ?? 0) ? one : best), undefined);
}

/** The shape that harms nobody, for an enemy: of those, the one that stands most before the spell is off it. */
export function harmlessShape(k: Knows, spell: string, x: number): string | undefined {
  const shaper = shaperOf(spell);
  if (!shaper || reshapedOf(k.lasting, x) || isSunk(k.world, k.storyId, x)) return undefined;
  const rank = (f: ShapeForm): number => mightOfSheet(f.sheet) - f.sheet.vitals!.hpMax / 100;
  return formsFor(k, shaper, x).reduce<ShapeForm | undefined>((best, one) => (!best || rank(one) < rank(best) ? one : best), undefined)?.name;
}

/** An enemy to whom somebody of their own side has given another shape: blows at it would only bring back what it was. */
export const letBe = (k: Pick<Knows, "lasting" | "fighters" | "me">, x: number): boolean => {
  const g = reshapedOf(k.lasting, x);
  return g !== undefined && k.fighters.find((f) => f.personId === g.by)?.side === k.me.side;
};
