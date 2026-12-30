// The spells the open world has of its own, as every screen of it knows them (docs/rulebook.md R200).
//
// The shared rules look a spell up by its name (src/shared/rulebook-own-now.ts), here as on the server. So the page
// asks for the world's list as a world opens, and hands it to them; the lists of the book's spells have them added.

import type { RuleEntry, RuleSectionView } from "../../shared/rulebook.ts";
import type { SpellListed } from "../../shared/rulebook-spell-list.ts";
import { ownSpellEntry, setOwnSpells } from "../../shared/rulebook-own-now.ts";
import type { OwnSpell } from "../../shared/rulebook-own-spell.ts";

const NONE: readonly OwnSpell[] = [];
let list = NONE;
let open = "";
let ready: Promise<void> = Promise.resolve();
setOwnSpells(() => list);

/** The page is on this world, or on none (""). Asked for once as it opens; `then` once they are here. */
export function openWorldSpells(worldId: string, ask: (worldId: string) => Promise<OwnSpell[]>, then: () => void): void {
  if (worldId === open) return;
  open = worldId;
  list = NONE;
  if (!worldId) return void (ready = Promise.resolve());
  ready = ask(worldId).then(
    (spells) => {
      if (open !== worldId || spells.length === 0) return;
      list = spells;
      then();
    },
    () => {
      // Asked again the next time the world is opened. The book's own spells can be used without it.
      if (open === worldId) open = "";
    },
  );
}
/** They were brought in, or one was taken out. */
export function haveWorldSpells(worldId: string, spells: readonly OwnSpell[]): void {
  if (worldId === open) list = spells;
}

/** The book's spells with the world's own among them. */
export async function withOwnEntries(book: Promise<RuleEntry[]>): Promise<RuleEntry[]> {
  const [entries] = await Promise.all([book, ready]);
  return list.length > 0 ? [...entries, ...list.map(ownSpellEntry)] : entries;
}
export async function withOwnListed(book: Promise<SpellListed[]>): Promise<SpellListed[]> {
  const [entries] = await Promise.all([book, ready]);
  return list.length > 0 ? [...entries, ...list.map((s) => ({ ...ownSpellEntry(s), about: s.about }))] : entries;
}
/** Where one of them is read: its own words, in the shape a section of the book has. Nothing for a section of the book. */
export async function ownSection(id: string): Promise<RuleSectionView | null> {
  if (!id.startsWith("own-spell:")) return null;
  await ready;
  const own = list.find((s) => `own-spell:${s.id}` === id);
  if (!own) throw new Error("This world has no such spell any more.");
  const said = [own.about, own.higher, own.yours && `Left to you: ${own.yours}`].filter(Boolean);
  return { section: { id, title: own.name, level: 3, page: 0, parent: null, chapter: "", blocks: said.map((text) => ({ type: "p", text })) as RuleSectionView["section"]["blocks"] }, path: [], below: [] };
}
