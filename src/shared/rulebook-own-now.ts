// Which spells of the world's own are there now (docs/rulebook.md R200).
//
// The tables of the book's spells (rulebook-zone.ts, rulebook-spell-leaves.ts and the rest) are asked by name, from a
// great many places that know no world. So the world that is being played says its own spells here, and every one of
// those tables looks here for a name it has not got: on the server for as long as one request lasts
// (src/server/rulebook/ownspells.ts), on the screen for as long as a world is open.

import type { SpellEntry } from "./rulebook.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import type { OwnDoes, OwnEffect, OwnSpell } from "./rulebook-own-spell.ts";
import type { SpellLeaves } from "./rulebook-spell-leaves.ts";
import type { SpellEffect } from "./rulebook-spells.ts";
import type { Cost } from "./rulebook-turn.ts";

const NONE: readonly OwnSpell[] = [];
let provide: () => readonly OwnSpell[] = () => NONE;
export const setOwnSpells = (fn: () => readonly OwnSpell[]): void => void (provide = fn);

export const ownKey = (name: string): string => name.replace(/\u2019/g, "'").trim().toLowerCase();
const maps = new WeakMap<readonly OwnSpell[], Map<string, OwnSpell>>();

/** The world's own spells, as they are now. */
export const ownSpellsNow = (): readonly OwnSpell[] => provide();
/** One of them, by its name. */
export function ownSpell(name: string): OwnSpell | undefined {
  const list = provide();
  if (list.length === 0) return undefined;
  let by = maps.get(list);
  if (!by) maps.set(list, (by = new Map(list.map((s) => [ownKey(s.name), s]))));
  return by.get(ownKey(name));
}
/** What the app does for one of them. */
export const ownDoes = (name: string): OwnDoes | undefined => ownSpell(name)?.does;

// ---- beside the book's -----------------------------------------------------------------------------------

/** One of the world's own in the shape the rule book's have, so that whatever reads a spell reads it too. */
export function ownSpellEntry(own: OwnSpell): SpellEntry {
  const { verbal, somatic, material } = own.components;
  return {
    id: `own-spell:${own.id}`,
    kind: "spell",
    name: own.name,
    // Where its words are read: the page answers this one itself, with no asking of the book.
    section: `own-spell:${own.id}`,
    page: 0,
    level: own.level,
    school: own.school,
    classes: own.classes,
    castingTime: own.castingTime,
    ritual: own.ritual,
    range: own.range,
    components: { verbal, somatic, material: material !== "", ...(material ? { materials: material } : {}), text: [verbal ? "V" : "", somatic ? "S" : "", material ? `M (${material})` : ""].filter(Boolean).join(", ") },
    duration: own.duration,
    concentration: own.concentration,
    ...(own.higher ? { scaling: own.higher } : {}),
  } as SpellEntry;
}
export const isOwnSpell = (entry: Pick<SpellEntry, "id">): boolean => entry.id.startsWith(`own-spell:`);
/** Everything it says, for whatever reads a spell's words. */
export const ownSpellText = (own: OwnSpell): string => [own.about, own.higher].filter(Boolean).join("\n");

/** What it rolls as it is cast, or done again, as the book's own spells say it. */
export function ownEffect(e: OwnEffect | undefined): SpellEffect | null {
  if (!e) return null;
  const { hurtSides: _hurt, chosen: _chosen, ...rest } = e;
  return { ...rest, when: "cast" };
}

/** What it leaves, with the damage type chosen and by the spell slot. */
export function ownLeaves(d: OwnDoes): SpellLeaves | undefined {
  const l = d.leaves;
  if (!l) return undefined;
  const chosen = (list: readonly Leaves[], choice: string): readonly Leaves[] => list.map((x) => (x.kinds?.includes("chosen") ? { ...x, kinds: x.kinds.map((k) => (k === "chosen" ? choice : k)) } : x));
  return {
    ...l,
    ...(d.most ? { most: d.most } : {}),
    ...(d.more ? { more: true } : {}),
    ...(d.keeps ? { says: d.keeps } : {}),
    ...(d.choice ? { choice: { ...d.choice, leaves: (choice: string) => chosen(l.leaves, choice) } } : {}),
  };
}
export const ownLeavesAt = (d: OwnDoes, slot: number, choice: string): readonly Leaves[] => {
  const by = [...(d.bySlot ?? [])].sort((a, b) => b.from - a.from).find((x) => slot >= x.from);
  const l = ownLeaves({ ...d, ...(by && d.leaves ? { leaves: { ...d.leaves, leaves: by.leaves } } : {}) });
  return l ? (l.choice && choice ? l.choice.leaves(choice) : l.leaves) : [];
};

const COSTS: Record<"bonus" | "magic" | "free", Cost[]> = { bonus: ["bonus"], magic: ["magic"], free: [] };
export const ownAgainCost = (d: OwnDoes | undefined): Cost[] | undefined => (d ? (d.again ? COSTS[d.again.costs] : d.leaves?.steers ? ["magic"] : []) : undefined);
