// When the spells someone chose for their class may change, for a sheet of a world (docs/rulebook.md R83). The rules
// are in src/shared/rulebook-spell-swap.ts; this adds the rule book, which says what level a spell is, which spells a
// feature gives whatever is chosen, and what the steps would offer.

import type { ArmorEntry, BackgroundEntry, ClassEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { classKeyOf } from "../../shared/rulebook-classes.ts";
import type { Character } from "../../shared/rulebook-levels.ts";
import { PREPARED, makerPlan } from "../../shared/rulebook-maker.ts";
import { alwaysPrepared, giftsOf } from "../../shared/rulebook-picks.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { chosenOn, hasSpell, spellHold, type Chosen, type SpellHold, type SpellKind } from "../../shared/rulebook-spell-swap.ts";
import { spellNamed, srd } from "./library.ts";

const spells = (): SpellEntry[] => srd().ofKind("spell") as SpellEntry[];

/** The spells of their own choosing on a sheet made from a class. Nothing for a sheet that names no class. */
export function chosenOf(sheet: Pick<Sheet, "casting" | "character">): Chosen {
  const c = sheet.character;
  if (!c) return { cantrips: [], spells: [] };
  const always = alwaysPrepared({ cls: c.cls, level: c.level, sub: c.choices?.subclass ?? false, picks: c.choices?.picks ?? {} }, { spells: spells() });
  return chosenOn(sheet.casting?.spells, (name) => spellNamed(name)?.level, always.map((a) => a.name));
}

/** backgrounds/background-descriptions: an Acolyte and a Sage have Magic Initiate, whose level 1 spell is written on the sheet by hand. */
const INITIATES: readonly string[] = ["background:acolyte", "background:sage"];

/**
 * How many prepared spells of level 1 and higher the sheet of this character may come to: the class's own number, and
 * room for what a feature has them add by hand (a background's Magic Initiate, a Warlock's Lessons of the First Ones,
 * and the two rituals of a Book of Shadows until the steps were asked for them: once chosen there they are always
 * prepared, and count against nothing). Nothing for a sheet that keeps no choices of the steps: what else is theirs is
 * not known.
 */
export function mostPrepared(c: Character): number | undefined {
  if (!c.choices) return undefined;
  const own = PREPARED[classKeyOf(c.cls) ?? ""]?.[c.level - 1];
  if (!own) return undefined;
  const took = (id: string): boolean => (c.choices?.picks.invocations ?? []).includes(id);
  const byHand = took("pact-of-the-tome") && (c.choices.picks["tome-rituals"] ?? []).length === 0;
  return own + (INITIATES.includes(c.background ?? "") ? 1 : 0) + (byHand ? 2 : 0) + (took("lessons-of-the-first-ones") ? 1 : 0);
}

/**
 * Keeps the choices of the steps in step with the sheet: a spell taken off the sheet leaves them, and one on the sheet
 * joins them while the class has a place for it and the steps would offer it. So the questions of the next level show
 * what the sheet has. What stands on the sheet beside the class's own number, as a feat's spell does, stays out of them.
 */
export function syncChoices(next: Character, was: Chosen, is: Chosen, held: readonly string[]): void {
  const choices = next.choices;
  if (!choices) return;
  const book = srd();
  const cls = book.ofKind("class").find((e): e is ClassEntry => e.kind === "class" && e.id === next.cls);
  if (!cls) return;
  const background = book.ofKind("background").find((e): e is BackgroundEntry => e.kind === "background" && e.id === next.background) ?? null;
  const weapons = book.ofKind("weapon").filter((e): e is WeaponEntry => e.kind === "weapon");
  const plan = makerPlan(cls, next.level, background, null, { armor: book.ofKind("armor").filter((e): e is ArmorEntry => e.kind === "armor"), weapons, spells: spells() }).spells;
  if (!plan) return;
  const gifts = giftsOf({ cls: next.cls, level: next.level, sub: choices.subclass, picks: choices.picks }, { weapons, spells: spells() });
  const room: Record<SpellKind, number> = { cantrips: plan.cantrips + gifts.moreCantrips, spells: plan.prepared };
  for (const kind of ["cantrips", "spells"] as const) {
    const list = choices[kind].filter((n) => !(hasSpell(was[kind], n) && !hasSpell(held, n)));
    for (const n of is[kind]) {
      if (hasSpell(list, n) || list.length >= room[kind]) continue;
      const offered = plan.list.find((s) => hasSpell([s.name], n) && (s.level === 0) === (kind === "cantrips"));
      // A Wizard prepares from the book: one that the kept book lacks would be refused by the steps.
      if (!offered || (kind === "spells" && choices.spellbook && !hasSpell(choices.spellbook, n))) continue;
      list.push(offered.name);
    }
    choices[kind] = list;
  }
}

/** The hold on each person's chosen spells, for the page that changes sheets. `rested`: when each last finished a Long Rest. */
export function spellHolds(sheets: Readonly<Record<number, Sheet>>, rested: Readonly<Record<number, string>>): Record<number, SpellHold> {
  const out: Record<number, SpellHold> = {};
  for (const [id, sheet] of Object.entries(sheets)) {
    const c = sheet.character;
    if (!c) continue;
    const hold = spellHold(c.cls, chosenOf(sheet), rested[Number(id)], c.spellsAt, c.cantripsAt);
    if (hold) out[Number(id)] = hold;
  }
  return out;
}
