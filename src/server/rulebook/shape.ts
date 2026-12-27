// Playing by the rule book: a Druid in a Beast's form.
//
// The rules are in src/shared/rulebook-shape.ts. Here is the reading: which
// form someone is in now, read back from the story's lines like everything
// else of the rule book, and their sheet as the story plays it while the form
// lasts. Wherever a story rolls for someone, it reads their sheet with
// `sheetIn`, so the Beast's Strength, Armor Class and attacks are the ones
// that count for exactly as long as the form does, and nothing has to be put
// on a sheet or taken off again.

import { classKeyOf } from "../../shared/rulebook-classes.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { formFromStatBlock } from "../../shared/rulebook-sheet.ts";
import { beastNamed, shapedSheet, type BeastForm } from "../../shared/rulebook-shape.ts";
import type { UseEvent } from "../../shared/rulebook-classes.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { srd } from "./library.ts";
import { listSheets, sheetOf } from "./light.ts";
import { isOn } from "./used.ts";

/** The book's stat blocks as forms, each read once: the book does not change while the app runs. */
const forms = new Map<string, BeastForm | null>();

/** A Beast of the book as a form, by its stat block's id. Nothing for anything that is no Beast a Druid can become. */
export function formOf(id: string): BeastForm | null {
  if (forms.has(id)) return forms.get(id) ?? null;
  const view = beastNamed(id) ? srd().entry(id) : null;
  const form = view && view.entry.kind === "creature" ? formFromStatBlock(view.entry, view.statBlock) : null;
  forms.set(id, form);
  return form;
}

/**
 * The Beast's form someone is in now, or nothing. The line that switched
 * their Wild Shape on names the Beast; a name the book has no Beast for (one
 * typed in before the forms were a list) gives no form, and they play by
 * their own sheet as they did then.
 */
export function shapeNow(world: WorldDb, storyId: number, personId: number, events?: UseEvent[]): BeastForm | null {
  if (!isOn(world, storyId, personId, "wild-shape", events)) return null;
  let what = "";
  for (const m of world.listMessages(storyId)) {
    const use = m.kind === "dice" ? parseJson<DiceRoll>(m.data)?.use : undefined;
    if (use?.personId === personId && use.on === "wild-shape") what = use.what ?? "";
  }
  const beast = beastNamed(what);
  return beast ? formOf(beast.id) : null;
}

const druid = (sheet: Sheet): boolean => classKeyOf(sheet.character?.cls) === "druid" && (sheet.character?.level ?? 0) >= 2;

/**
 * One person's sheet as a story plays it now: their own, or in a Beast's form
 * the Beast's stat block laid over it. Never save this one.
 */
export function sheetIn(world: WorldDb, storyId: number, personId: number, events?: UseEvent[]): Sheet {
  const own = sheetOf(world, personId);
  if (!druid(own)) return own;
  const form = shapeNow(world, storyId, personId, events);
  return form ? shapedSheet(own, form) : own;
}

/** Everyone's sheets as a story plays them now. */
export function sheetsIn(world: WorldDb, storyId: number): Record<number, Sheet> {
  const sheets = listSheets(world);
  for (const [id, own] of Object.entries(sheets)) {
    if (!druid(own)) continue;
    const form = shapeNow(world, storyId, Number(id));
    if (form) sheets[Number(id)] = shapedSheet(own, form);
  }
  return sheets;
}
