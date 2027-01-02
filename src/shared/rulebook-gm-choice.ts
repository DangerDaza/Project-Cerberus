// What a stat block leaves to whoever runs the game (docs/rulebook.md R259).
//
// A Half-Dragon's stat block names no damage type of its own: "The half-dragon is related to a type of dragon associated
// with one of the following damage types (GM's choice): Acid, Cold, Fire, Lightning, or Poison. This choice affects
// other aspects of the stat block." And a Swarm of Insects has "20 ft., Climb or Fly 20 ft. (GM's choice)".
//
// The choice is put into the stat block's own words before a sheet is made of them, so everything that reads a stat
// block reads what it says for this one, and nothing else has to know there was a choice.

import { DRAGONS } from "./rulebook-born.ts";
import type { CreatureEntry, RuleStatBlock } from "./rulebook.ts";

export interface GmChoice {
  /** What is asked, as a form has it. */
  label: string;
  options: readonly { id: string; name: string; /** What the narrator is told of it, in plain words. */ told: string }[];
}

interface Left extends GmChoice {
  /** The option some words of the story name, if they name one. */
  named: (words: string) => string | undefined;
  /** What the stat block's words become with it chosen. */
  swaps: (id: string) => readonly (readonly [string, string])[];
}

/** Half-Dragon, Draconic Origin: the five damage types, in the book's order. */
const KINDS = ["Acid", "Cold", "Fire", "Lightning", "Poison"] as const;
const BREATHES: Readonly<Record<(typeof KINDS)[number], RegExp>> = {
  Acid: /\bacid/i,
  Cold: /\b(cold|frost|ice|icy)\b/i,
  Fire: /\b(fire|fiery|flame|flaming)/i,
  Lightning: /\blightning\b/i,
  Poison: /\b(poison|venom)/i,
};
/** Words that say what it breathes, and not what is near it. */
const BREATH = /\b(breath\w*|spit\w*|blood\w*|origin|kin)\b/i;

const LEFT: Readonly<Record<string, Left>> = {
  "creature:half-dragon": {
    label: "Its dragon",
    options: KINDS.map((kind) => ({
      id: kind,
      name: `${kind} (${DRAGONS.filter((d) => d.kind === kind).map((d) => d.name).join(", ")})`,
      told: `It has the blood of a dragon that breathes ${kind.toLowerCase()}.`,
    })),
    named: (words) => {
      const colour = DRAGONS.find((d) => new RegExp(`\\b${d.name}\\b`, "i").test(words));
      if (colour) return colour.kind;
      return BREATH.test(words) ? KINDS.find((k) => BREATHES[k].test(words)) : undefined;
    },
    swaps: (kind) => [
      ["Damage type chosen for the Draconic Origin trait below", kind],
      ["damage of the type chosen for the Draconic Origin trait", `${kind} damage`],
    ],
  },
  "creature:swarm-of-insects": {
    label: "How it gets about",
    options: [
      { id: "Climb", name: "It climbs", told: "It crawls over walls and ceilings." },
      { id: "Fly", name: "It flies", told: "It is on the wing." },
    ],
    named: (words) =>
      /\b(fly|flies|flying|wasps?|bees?|hornets?|locusts?|mosquito\w*|gnats?|moths?|wings?|winged)\b/i.test(words)
        ? "Fly"
        : /\b(spiders?|centipedes?|beetles?|ants?|cockroach\w*|roach\w*|scorpions?|crawl\w*|climb\w*)\b/i.test(words)
          ? "Climb"
          : undefined,
    swaps: (how) => [["Climb or Fly 20 ft. (GM’s choice)", `${how} 20 ft.`]],
  },
};

/** What the stat block of that id leaves open, or nothing. */
export const gmChoice = (id: string): GmChoice | undefined => LEFT[id];

/** The option the story's words name for it. */
export const namedChoice = (id: string, words: string): string | undefined => LEFT[id]?.named(words);

const swapped = <T>(value: T, swaps: readonly (readonly [string, string])[]): T => {
  if (typeof value === "string") return swaps.reduce((text, [from, to]) => text.replaceAll(from, to), value as string) as T;
  if (Array.isArray(value)) return value.map((v) => swapped(v, swaps)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapped(v, swaps)])) as T;
  return value;
};

/** A stat block with what it leaves open chosen. One that leaves nothing open, or an option it has not, comes back as it was. */
export function withChoice<E extends Pick<CreatureEntry, "id" | "fields">, B extends Pick<RuleStatBlock, "sections"> | undefined>(entry: E, block: B, id: string | undefined): { entry: E; block: B } {
  const left = LEFT[entry.id];
  if (!left || !left.options.some((o) => o.id === id)) return { entry, block };
  const swaps = left.swaps(id!);
  return { entry: { ...entry, fields: swapped(entry.fields, swaps) }, block: block && { ...block, sections: swapped(block.sections, swaps) } };
}

/** What the narrator is told of the option, in plain words. */
export const choiceTold = (entryId: string, id: string | undefined): string => LEFT[entryId]?.options.find((o) => o.id === id)?.told ?? "";
