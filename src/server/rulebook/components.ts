// What keeps somebody from a spell for want of one of its components (docs/rulebook.md R267 to R269): the voice, a free
// hand, and the things it asks for.
//
// spells/casting-spells/components: "If the spellcaster can't provide one or more of a spell's components, the
// spellcaster can't cast the spell."

import { classLevel } from "../../shared/rulebook-multi.ts";
import { asksOf, focusWhy, provide, type Provided } from "../../shared/rulebook-costly.ts";
import { muteWhy } from "../../shared/rulebook-forms.ts";
import { freeHands, holding, GRAPPLE } from "../../shared/rulebook-grapple.ts";
import { inHand } from "../../shared/rulebook-lamps.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import type { SpellEntry } from "../../shared/rulebook.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { packKept } from "./goods.ts";
import { silencedNow } from "./hush.ts";
import { lastingNow } from "./stance.ts";

/** How somebody casts one spell, where that changes what it takes. */
export interface Casts {
  /** How many it is cast at. */
  targets?: number;
  /** Subtle Spell: "without any Verbal, Somatic, or Material components, except Material components that are consumed by the spell or that have a cost specified in the spell". */
  subtle?: boolean;
  /** "requiring no spell components": an action of a stat block. */
  bare?: boolean;
  /** "without expending a spell slot or needing Material components": Divine Intervention, and a hag's Coven Magic. */
  given?: boolean;
}

/** What somebody has to cast with. */
export interface Parts {
  /** Why a spell is not cast for want of a component, or "". With Subtle Spell what is left is only what has a price. */
  why(entry: SpellEntry, how?: Casts): string;
  /** The things with a price that go with a casting. Nothing where it asks for none, or where nobody asks them for any. */
  things(entry: SpellEntry, how?: Casts): Provided | undefined;
}

const isSubs = (sheet: Sheet, spell: string): boolean => spell === "Summon Dragon" && classLevel(sheet.character, "sorcerer") >= 18;

/**
 * What one person has to cast with. Their belongings are read once, and only for a spell that asks for something.
 *
 * Nobody is asked for things whose belongings were never written down, as with ammunition (R62), nor whoever casts from a
 * stat block: every Spellcasting the book prints is "requiring no Material components", and its save DC stands on the sheet.
 */
export function partsOf(world: WorldDb, storyId: number, person: { id: number; name: string }, sheet: Sheet, on: readonly Given[] = lastingNow(world, storyId)): Parts {
  let pack: ReturnType<typeof packKept> | undefined;
  const goods = (): ReturnType<typeof packKept> => (pack ??= packKept(world, person.id));
  const printed = sheet.casting?.dc !== null && sheet.casting?.dc !== undefined;
  const hush = on.find((g) => g.what === "hushed" && g.personId === person.id);
  const things = (entry: SpellEntry, how: Casts = {}): Provided | undefined => {
    if (printed || how.bare || how.given || !entry.components.material || isSubs(sheet, entry.name)) return undefined;
    const asks = asksOf(entry);
    const has = asks.length > 0 ? goods() : null;
    return has ? provide(person.name, entry.name, asks, has, how.targets ?? 1) : undefined;
  };
  return {
    things,
    why(entry, how = {}) {
      if (how.bare) return "";
      const c = entry.components;
      if (c.verbal && !how.subtle) {
        if (hush) return `${person.name} casts no spell with a Verbal component: ${hush.source}.`;
        const mute = muteWhy(sheet, on, person.id, person.name);
        if (mute) return mute;
        const silence = silencedNow(world, storyId).get(person.id);
        if (silence) return `${person.name} is in ${silence.by === person.id ? "their own" : "a"} Silence, and no spell with a Verbal component is cast there. They have to be out of it first.`;
      }
      const hands = !how.subtle && (c.somatic || (c.material && !how.given && !printed)) ? handWhy(person.name, entry, sheet, on, person.id) : "";
      if (hands) return hands;
      const costly = things(entry, how);
      if (costly) return costly.why;
      if (!c.material || how.subtle || how.given || printed || isSubs(sheet, entry.name)) return "";
      // True Strike's weapon is chosen with the casting, and is what it asks for.
      if (entry.name === "True Strike") return "";
      const has = goods();
      return has ? focusWhy(person.name, entry, sheet, has.things) : "";
    },
  };
}

/** spells/casting-spells/components/somatic-s: "A spellcaster must use at least one of their hands to perform these movements." */
function handWhy(who: string, entry: SpellEntry, sheet: Sheet, on: readonly Given[], personId: number): string {
  if (freeHands(sheet.worn, on, personId) > 0) return "";
  const full = [...(sheet.worn?.shield ? ["a shield"] : []), ...holding(on, personId).filter((g) => g.source === GRAPPLE).map((g) => g.who), ...inHand(on, personId).map((g) => (g.cast ? g.source : `a lit ${g.source.toLowerCase()}`))];
  return `${entry.name} takes a free hand, and ${who} has none while they hold ${full.join(" and ")}.`;
}
