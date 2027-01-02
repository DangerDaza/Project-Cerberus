// The words and the options of Alter Self (docs/rulebook.md R285). What they do to whoever has one is in rulebook-gills.ts.
//
// Pure rules, held against the book's sentences by tests/unit/rulebook-alter.test.ts.

import type { Given } from "./rulebook-lasting.ts";

export const ALTER_SELF = "Alter Self";
export const AQUATIC = "Aquatic Adaptation";
export const LOOKS = "Change Appearance";

/** spells/spell-descriptions/alter-self, Natural Weapons: "You grow claws (Slashing), fangs (Piercing), horns (Piercing), or hooves (Bludgeoning)." */
export const GROWTHS: Readonly<Record<string, "Slashing" | "Piercing" | "Bludgeoning">> = { Claws: "Slashing", Fangs: "Piercing", Horns: "Piercing", Hooves: "Bludgeoning" };

/** "Choose one of the following options." The third has four ways to take it. */
export const ALTERS: readonly string[] = [AQUATIC, LOOKS, ...Object.keys(GROWTHS)];

/** What somebody's Alter Self is now. */
export const alteredOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "altered" && g.personId === personId);

/**
 * What it can become from what it is: "you can take a Magic action to replace the option you chose with a different one."
 * Claws for fangs is the same option. Of how they look: "For the duration, you can take a Magic action to change your
 * appearance in this way again."
 */
export const altersFrom = (now: string | undefined): string[] => ALTERS.filter((form) => form === LOOKS || (form in GROWTHS ? !((now ?? "") in GROWTHS) : form !== now));

export const ALTER_AGAIN = "Another form";
export const ALTER_AGAIN_TEXT = "They replace the option they chose with a different one.";
export const alteredSays = (who: string, form: string): string => (form === AQUATIC ? `${who} sprouts gills and webs between the fingers.` : form === LOOKS ? `${who} changes how they look.` : `${who} grows ${form.toLowerCase()}.`);

export const ALTER_KEEPS =
  "For an hour at most, while Alter Self is held, its caster has the option chosen. Aquatic Adaptation: they breathe under water and swim as fast as they walk. Claws, fangs, horns or hooves: their Unarmed Strike deals 1d6, and goes by their spellcasting ability. Change Appearance is for the story to tell. A Magic action, under Features, takes another option.";
