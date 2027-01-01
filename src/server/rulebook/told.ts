// What the narrator is told about the people of a story who have a class on
// their sheet: class, level, where they come from, what they are armed with
// and, for a caster, their spells. The words are made in
// src/shared/rulebook-told.ts; this reads the sheets and looks the names up
// in the rule book.
//
// It changes only when a sheet or the cast does, so it stands with the parts
// of the prompt that are read again at the cached price, right after the
// cast. Nothing here is sealed: a sheet is the player's own to read.

import { backgroundsIn } from "../../shared/rulebook-background.ts";
import { ownBackgrounds } from "./backgrounds.ts";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { classWord, speciesIn } from "../../shared/rulebook-levels.ts";
import { makerPlan, type MakerBook } from "../../shared/rulebook-maker.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { toldBlock, toldOf, type ToldNames } from "../../shared/rulebook-told.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { allSpells, srd, type Rulebook } from "./library.ts";
import { getSetting, hasSheet, sheetOf } from "./light.ts";
import { ownSpecies } from "./species.ts";
import { isMulti, partsOf } from "../../shared/rulebook-multi.ts";

/** The names one sheet's class, species and background stand for, and the armour its starting equipment came to. */
function namesFor(sheet: Sheet, classes: readonly ClassEntry[], backgrounds: readonly BackgroundEntry[], species: readonly SpeciesEntry[], gear: MakerBook): ToldNames {
  const c = sheet.character;
  const cls = c ? classes.find((x) => x.id === c.cls) : undefined;
  const background = c?.background ? (backgrounds.find((x) => x.id === c.background) ?? null) : null;
  const kind = c?.species ? (species.find((x) => x.id === c.species) ?? null) : null;
  const names: ToldNames = { cls: cls?.name ?? "", ...(isMulti(c) && c ? { classes: partsOf(c).map((p) => classes.find((x) => x.id === p.cls)?.name ?? classWord(p.cls)) } : {}), species: kind?.name ?? "", background: background?.name ?? "", armor: "", shield: false };
  // The steps keep which starting equipment was taken, by letter: what was worn is read from the same plan that asked.
  if (c && cls && c.choices) {
    const plan = makerPlan(cls, c.level, background, kind, gear);
    plan.equipment.forEach((choice, i) => {
      const option = choice.options.find((o) => o.key === c.choices?.equipment[i]);
      if (option?.gear.armor) names.armor = option.gear.armor.name;
      if (option?.gear.shield) names.shield = true;
    });
  }
  // A sheet that says what is worn now is believed over what they started with.
  if (sheet.worn) {
    names.armor = sheet.worn.armor;
    names.shield = sheet.worn.shield;
  }
  return names;
}

/**
 * The player's character and the story's cast, each who has a class, a line
 * apiece. Empty in a world that is not played by the rule book, and when
 * nobody in the story has a class.
 */
export function sheetLines(world: WorldDb, storyId: number, book: Rulebook = srd()): string {
  const mode = getSetting(world).mode;
  if (mode === "off") return "";
  const story = world.getStory(storyId);
  if (!story) return "";
  const ids = [...new Set([story.player_id, ...world.storyCastIds(storyId)])].filter((id) => hasSheet(world, id));
  const sheets = ids.map((id) => ({ id, sheet: sheetOf(world, id) })).filter((x) => x.sheet.character);
  if (sheets.length === 0) return "";
  const classes = book.ofKind("class").filter((e): e is ClassEntry => e.kind === "class");
  const backgrounds = backgroundsIn(
    book.ofKind("background").filter((e): e is BackgroundEntry => e.kind === "background"),
    ownBackgrounds(world),
  );
  const species = speciesIn(
    book.ofKind("species").filter((e): e is SpeciesEntry => e.kind === "species"),
    ownSpecies(world, book),
  );
  const gear: MakerBook = {
    armor: book.ofKind("armor").filter((e): e is ArmorEntry => e.kind === "armor"),
    weapons: book.ofKind("weapon").filter((e): e is WeaponEntry => e.kind === "weapon"),
    spells: allSpells(book),
  };
  return toldBlock(
    sheets.map(({ id, sheet }) => ({
      name: world.getPerson(id)?.name ?? "",
      words: toldOf(sheet, namesFor(sheet, classes, backgrounds, species, gear), mode === "full"),
    })),
  );
}
