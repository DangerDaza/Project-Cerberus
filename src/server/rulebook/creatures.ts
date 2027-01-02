// The creatures of the book as somebody's sheet, each read once: the book does not change while the app runs.

import type { CreatureEntry } from "../../shared/rulebook.ts";
import { formFromStatBlock } from "../../shared/rulebook-sheet.ts";
import type { ShapeForm } from "../../shared/rulebook-polymorph.ts";
import { srd } from "./library.ts";

const forms = new Map<string, ShapeForm | null>();

/** A creature of the book by its name, as its stat block has it, or nothing. */
export function creatureNamed(name: string): ShapeForm | null {
  const key = name.trim().toLowerCase();
  const had = forms.get(key);
  if (had !== undefined) return had;
  const entry = allCreatures().find((e) => e.name.toLowerCase() === key);
  const view = entry && srd().entry(entry.id);
  const form = view?.entry.kind === "creature" && view.statBlock ? formFromStatBlock(view.entry, view.statBlock) : null;
  forms.set(key, form);
  return form;
}

export const allCreatures = (): CreatureEntry[] => srd().ofKind("creature").filter((e): e is CreatureEntry => e.kind === "creature");
