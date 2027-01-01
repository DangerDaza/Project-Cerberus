// What the narrator is told about someone who has a class: one line of plain
// words, so that it writes a Fighter as a Fighter and does not hand a Wizard
// a greatsword. The app keeps the numbers; none of them is told here. A level
// is told as a number because it is the shortest honest word for how seasoned
// someone is, and the lines above it say never to write it.
//
// Only what the sheet holds is told. A sheet keeps weapons as attacks and
// spells as spells, and with the steps' choices it keeps which starting
// equipment was taken, from which the armour they set out in is read. What
// someone carries is told apart from this, reply by reply (server/rulebook/goods.ts).

import { featFeatures } from "./rulebook-featlist.ts";
import { bloodOf, senses } from "./rulebook-born.ts";
import { classWord } from "./rulebook-levels.ts";
import { bornOf } from "./rulebook-played.ts";
import { subclassOf, SUBCLASS_LEVEL } from "./rulebook-classes.ts";
import type { Sheet } from "./rulebook-play.ts";
import { isMulti, partsOf, totalLevel } from "./rulebook-multi.ts";

/** The names a sheet's ids stand for, looked up in the rule book by whoever asks. */
export interface ToldNames {
  /** "Fighter". */
  cls: string;
  /** The name of each class of somebody with more than one, in the sheet's order. */
  classes?: readonly string[];
  /** "Human", or one of the world's own, or nothing. */
  species: string;
  /** "Soldier", or nothing. */
  background: string;
  /** The armour of the starting equipment they chose in the steps: "Chain Mail". Nothing when the sheet does not say. */
  armor: string;
  /** They chose a Shield with it. */
  shield: boolean;
}

/** Weapons named on one line, at most. A sheet may hold twelve attacks, and a storyteller needs the ones they reach for first. */
export const TOLD_WEAPONS = 4;
/** Spells named on one line, at most: the rest are counted. */
export const TOLD_SPELLS = 12;

const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

/**
 * One person's line, without their name: "a level 3 Fighter (Champion), a
 * Human, a Soldier by background. Armed with a Longsword and a Light
 * Crossbow. Set out in Chain Mail with a Shield." Empty for a sheet that
 * names no class.
 *
 * `full` is whether the world keeps attacks and spells at all: a world played
 * Light does not, and what an older sheet holds of them is not told there.
 */
export function toldOf(sheet: Pick<Sheet, "character" | "attacks" | "casting">, names: ToldNames, full: boolean): string {
  const c = sheet.character;
  if (!c || !names.cls) return "";
  const called = (p: NonNullable<Sheet["character"]>, name: string): string => {
    const sub = p.level >= SUBCLASS_LEVEL && p.choices?.subclass === true ? subclassOf(p.cls) : null;
    return `${name}${sub ? ` (${sub.name})` : ""}`;
  };
  const what = [
    isMulti(c)
      ? `someone of level ${totalLevel(c)}: ${listed(partsOf(c).map((p, i) => `a level ${p.level} ${called(p, names.classes?.[i] ?? classWord(p.cls))}`))} in one`
      : `a level ${c.level} ${called(c, names.cls)}`,
  ];
  const { kin, born } = bornOf(sheet);
  const blood = bloodOf(kin, born);
  if (names.species) what.push(`${aOr(names.species)}${blood ? ` (${blood})` : ""}`);
  if (names.background) what.push(`${aOr(names.background)} by background`);
  // What only the story can hold of a feat of theirs.
  const told = featFeatures(c).flatMap((f) => (f.gives?.told && f.level <= totalLevel(c) ? [`This one ${f.gives.told.replace(/\.$/, "")}.`] : []));
  const out = [`${what.join(", ")}.`, ...senses(kin, born), ...told];
  if (full) {
    const weapons = [...new Set((sheet.attacks ?? []).map((a) => a.name.trim()).filter(Boolean))];
    if (weapons.length > 0) {
      const shown = weapons.slice(0, TOLD_WEAPONS).map(aOr);
      out.push(`Armed with ${listed(weapons.length > TOLD_WEAPONS ? [...shown, "more besides"] : shown)}.`);
    }
    if (names.armor) out.push(`Set out in ${names.armor}${names.shield ? " with a Shield" : ""}.`);
    else if (names.shield) out.push("Set out with a Shield.");
    const spells = [...new Set((sheet.casting?.spells ?? []).map((s) => s.name.trim()).filter(Boolean))];
    if (spells.length > 0) {
      const shown = spells.slice(0, TOLD_SPELLS);
      const more = spells.length - shown.length;
      out.push(`Spells they have ready: ${more > 0 ? `${shown.join(", ")} and ${more} more` : listed(shown)}.`);
    }
  }
  return out.join(" ");
}

/** What stands above the lines: how to use them, said once. */
export const TOLD_HEAD =
  "What these people are by the rule book. Write each as what they are: it shows in how they carry themselves, what they reach for and what they can do. " +
  "A level runs from 1, someone just starting out, to 20, a legend. Let it show in how sure they are, and never write the number, the word \"level\", or a class or a spell as a word of the game: say them in the story's own words. " +
  "Nobody wields a weapon or casts a spell that is not named for them here, unless the story itself has put it in their hands.";

/** The whole part, or nothing when nobody in the story has a class. */
export function toldBlock(lines: readonly { name: string; words: string }[]): string {
  const said = lines.filter((l) => l.words !== "");
  if (said.length === 0) return "";
  return `<sheets>\n${TOLD_HEAD}\n${said.map((l) => `- ${l.name}: ${l.words}`).join("\n")}\n</sheets>`;
}
