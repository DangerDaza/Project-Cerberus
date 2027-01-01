// When what someone chose of what their species offers may change (docs/rulebook.md R84). The owner: "we start with
// the rules as rigid as possible then make them lose not the other way around". The book has each of these chosen
// once, with the species ("Some traits involve making a choice from a handful of options",
// character-origins/character-species/parts-of-a-species/special-traits), and says of two of them alone that they change:
//
// - a High Elf's cantrip: "Whenever you finish a Long Rest, you can replace that cantrip with a different cantrip from
//   the Wizard spell list".
// - Magic Initiate (feats/feat-descriptions/origin-feats/magic-initiate): "Whenever you gain a new level, you can
//   replace one of the spells you chose for this feat with a different spell of the same level from the chosen spell
//   list".
//
// Choosing what was never chosen replaces nothing and is free. Pure: the server refuses by it, and the sheet shows by
// it what can be changed.

import { bornAnswer, type Born } from "./rulebook-born.ts";
import { FEATS_FROM, featFrom, typesAnew, type FeatFrom } from "./rulebook-feats.ts";
import type { Character } from "./rulebook-levels.ts";

/** What is chosen once, and how a refusal names it. */
const FOR_GOOD: readonly { id: keyof Born; name: string }[] = [
  { id: "gift", name: "Giant Ancestry" },
  { id: "ancestry", name: "Draconic Ancestry" },
  { id: "lineage", name: "lineage" },
  { id: "ability", name: "spellcasting ability" },
  { id: "size", name: "size" },
  { id: "feat", name: "Origin feat" },
  { id: "list", name: "spell list" },
  { id: "trained", name: "skills and tools" },
  { id: "expert", name: "Expertise" },
  { id: "learned", name: "spells of the feat" },
];
/** The spells of Magic Initiate: two cantrips, and one of level 1. */
const INITIATE = ["spells", "spell"] as const;

type Of = Pick<Character, "species" | "level" | "born" | "bornAt">;
type OfFeats = Pick<Character, "cls" | "background" | "level" | "choices" | "feats" | "ground" | "ownFeats">;

const holds = (list: readonly string[], name: string): boolean => list.some((x) => x.toLowerCase() === name.toLowerCase());
const gone = (saved: readonly string[], next: readonly string[]): string[] => saved.filter((x) => !holds(next, x));
const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** The Wizard cantrip a High Elf knows: the book's own until another took its place. Nothing for anyone else. */
export const elfCantrip = (born: Born | undefined): string | undefined => (born?.lineage === "high" ? (born.cantrip ?? "Prestidigitation") : undefined);
const rests = (rested: string | undefined, at: string | undefined): boolean => rested !== undefined && rested > (at ?? "");
const swapped = (saved: Born, next: Born | undefined): string[] => INITIATE.flatMap((id) => gone(bornAnswer(saved, id), bornAnswer(next, id)));

/** Why what was chosen cannot go from what is saved to what is asked, or nothing when it can. `rested`: when they last finished a Long Rest. */
export function bornProblem(saved: Of, next: Of, rested: string | undefined, by = "their species"): string {
  const was = saved.born;
  // Another species is another person to the book: nothing chosen for the first one is asked about.
  if (!was || saved.species !== next.species) return "";
  const fixed = FOR_GOOD.filter((f) => gone(bornAnswer(was, f.id), bornAnswer(next.born, f.id)).length > 0);
  if (fixed.length > 0) {
    return `Their ${listed(fixed.map((f) => f.name))} ${fixed.length === 1 && fixed[0]!.id !== "trained" && fixed[0]!.id !== "learned" ? "was" : "were"} chosen once, with ${by}, and the rule book does not let that change. Only a character made anew chooses again.`;
  }
  const cantrip = elfCantrip(was);
  if (cantrip && cantrip.toLowerCase() !== elfCantrip(next.born)?.toLowerCase() && !rests(rested, saved.bornAt)) {
    return `A High Elf replaces their Wizard cantrip when they finish a Long Rest${saved.bornAt ? ", and they have finished none since it was last settled" : ""}. ${cantrip} stays theirs until then.`;
  }
  const off = swapped(was, next.born);
  const may = Math.max(0, next.level - saved.level);
  if (off.length > may) {
    return may === 0
      ? `Magic Initiate lets them replace one of its spells when they gain a level, and not between levels. ${listed(off)} ${off.length === 1 ? "stays" : "stay"} theirs until then.`
      : `Each new level lets them replace one spell of Magic Initiate, and not more: ${listed(off)} were taken off.`;
  }
  return "";
}

/** When a High Elf's cantrip was last settled, for the sheet to keep: moved on when it was first known or replaced. */
export function bornSettled(saved: Of | undefined, next: Of, now: string): string | undefined {
  const is = elfCantrip(next.born);
  if (!is) return undefined;
  const was = saved && saved.species === next.species ? elfCantrip(saved.born) : undefined;
  return was?.toLowerCase() === is.toLowerCase() ? saved?.bornAt : now;
}

/** One question as the sheet shows it: which of its answers stay, and why, in words. */
export interface BornKeep {
  keep: string[];
  says: string;
}

/** What of the answers saved cannot be changed now, by question, with the answers as they stand on the page. */
export function bornKeeps(saved: Of, next: Of, rested: string | undefined, by = "the species"): Partial<Record<keyof Born, BornKeep>> {
  const out: Partial<Record<keyof Born, BornKeep>> = {};
  const was = saved.born;
  if (!was || saved.species !== next.species) return out;
  for (const { id } of FOR_GOOD) {
    const keep = [...bornAnswer(was, id)];
    if (keep.length > 0) out[id] = { keep, says: `Chosen once, with ${by}, and it stays.` };
  }
  const cantrip = elfCantrip(was);
  if (cantrip) {
    const may = rests(rested, saved.bornAt);
    out.cantrip = { keep: may ? [] : [cantrip], says: may ? "They have finished a Long Rest: it can be replaced." : `${cantrip} stays until they finish a Long Rest.` };
  }
  const left = Math.max(0, next.level - saved.level) - swapped(was, next.born).length;
  for (const id of INITIATE) {
    const mine = bornAnswer(was, id);
    if (mine.length === 0) continue;
    const says = next.level > saved.level ? "With the new level, one spell of this feat can be replaced." : "Those saved stay until they gain a level, which lets one spell of this feat be replaced.";
    out[id] = { keep: left > 0 ? [] : mine.filter((x) => holds(bornAnswer(next.born, id), x)), says };
  }
  return out;
}

// ---- the feats of a background and of an invocation ------------------------------------------------

/** One place's feat on both sheets, as a species' answers are asked about. Nothing when it is new, or another background's: then it is chosen afresh. */
function bothOf(saved: OfFeats, next: OfFeats, from: FeatFrom): [Of, Of] | undefined {
  const was = featFrom(saved, from);
  const is = featFrom(next, from);
  if (!was || !is || (from === "background" && saved.background !== next.background)) return undefined;
  return [{ species: null, level: saved.level, born: was }, { species: null, level: next.level, born: is }];
}

/** Why what was chosen of these feats cannot go from what is saved to what is asked, or nothing when it can. */
export function featProblem(saved: OfFeats, next: OfFeats): string {
  for (const from of FEATS_FROM) {
    const both = bothOf(saved, next, from);
    const problem = both ? bornProblem(...both, undefined, "the feat") : "";
    if (problem) return problem;
    if (both && !typesAnew(next, from) && gone(bornAnswer(both[0].born, "types"), bornAnswer(both[1].born, "types")).length > 0) return "The damage type of a feat was chosen once, and the rule book does not let that change. Only a character made anew chooses again.";
  }
  return "";
}

/** What of the answers saved for one of these feats cannot be changed now. */
export function featKeeps(saved: OfFeats, next: OfFeats, from: FeatFrom): Partial<Record<keyof Born, BornKeep>> {
  const both = bothOf(saved, next, from);
  if (!both) return {};
  const types = bornAnswer(both[0].born, "types");
  return { ...bornKeeps(...both, undefined, "the feat"), ...(types.length > 0 && !typesAnew(next, from) ? { types: { keep: [...types], says: "Chosen once, with the feat, and it stays." } } : {}) };
}
