// What the saving throw of a turn's end does besides ending something: the damage of one that failed (Phantasmal Killer),
// and the caster's Concentration on a spell that one that succeeded ended (docs/rulebook.md R156).

import { hurtsWhy, noHarm } from "../../shared/rulebook-area.ts";
import { damageTypeFrom, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import { ENFEEBLED_DIE, feebleDamageWhy, lastingFeeble } from "../../shared/rulebook-lasting.ts";
import { afterWords, didWords } from "../../shared/rulebook-short.ts";
import { castingOf, heldLine, type Held } from "../../shared/rulebook-spells.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { dieOf } from "./dice.ts";
import { hurtNow } from "./full.ts";
import { spellEvents } from "./hold.ts";
import { lastingNow } from "./stance.ts";

export interface Wound {
  book?: BookEvent;
  stood?: Stood;
  held?: Held;
  says: string[];
}

/** A spell's damage in another line. The dice are the caster's, and so is what is taken off them (docs/rulebook.md R105). */
export function spellHurts(world: WorldDb, storyId: number, on: { personId: number; by: number; source: string }, deals: { count: number; sides: number; kind: string }): Wound {
  const dice = Array.from({ length: deals.count }, () => dieOf(on.by, deals.sides));
  const feeble = lastingFeeble(lastingNow(world, storyId), on.by);
  const off = feeble ? dieOf(on.by, ENFEEBLED_DIE) : 0;
  const amount = Math.max(0, dice.reduce((a, b) => a + b, 0) - off);
  const why = [hurtsWhy(on.source, dice, deals.sides, deals.kind), ...(feeble ? [feebleDamageWhy(feeble.source, off)] : [])];
  const hurt = amount > 0 ? hurtNow(world, storyId, on.personId, amount, damageTypeFrom(deals.kind) ?? "", { from: on.source }) : null;
  if (!hurt) return { says: [...why, noHarm(world.getPerson(on.personId)?.name ?? "")] };
  const e = hurt.book;
  return { ...hurt, says: [...why, ...(e.type === "damage" ? [`${e.who} takes ${didWords(e)} and ${afterWords(hurt.stood)}.`, ...e.because] : []), ...(hurt.held ? [heldLine(hurt.held)] : [])] };
}

/** A spell ended by its own words: whoever cast it holds it no longer. Null when they hold another by now. */
export function letsGo(world: WorldDb, storyId: number, by: number, spell: string): Wound | null {
  if (castingOf(spellEvents(world, storyId), by).holding !== spell) return null;
  return { held: { personId: by, who: world.getPerson(by)?.name ?? "", spell, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] }, says: [`${spell} ends.`] };
}
