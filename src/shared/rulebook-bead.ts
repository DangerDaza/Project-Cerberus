// Delayed Blast Fireball (spells/spell-descriptions/delayed-blast-fireball): a bead that lies where it was sent while
// its caster holds the spell, grows with each of their turns, and explodes as the spell ends (docs/rulebook.md R154).
//
// Nothing of it is stored: the dice it has come from the casting's line and the turns passed since
// (src/server/rulebook/bead.ts). The spell's sentences are held against the book by tests/unit/rulebook-bead.test.ts.

import type { SpellEffect } from "./rulebook-spells.ts";

export const BEAD = "Delayed Blast Fireball";
export const isBead = (spell: string): boolean => spell === BEAD;

/** "The spell's base damage is 12d6", "half as much damage on a successful one", "increases by 1d6 for each spell slot level above 7". */
export const BEAD_EFFECT: SpellEffect = {
  attack: null,
  save: "dex",
  half: true,
  when: "end",
  damage: [{ count: 12, sides: 6, plus: 0, kind: "Fire", mod: false }],
  heal: null,
  perSlot: { count: 1, sides: 6, plus: 0, kind: "", all: false },
  cantrip: null,
};

/** "Concentration, up to 1 minute": ten of the caster's turns, and twice that with Extended Spell. */
export const beadTurns = (extended: boolean): number => (extended ? 20 : 10);

/** What the form says the app keeps of it. */
export const BEAD_KEEPS =
  "The bead waits while the spell is held, and its damage grows by 1d6 each time its caster's turn ends in a fight. It explodes when the spell ends, however that comes about: let go of, lost, or after a minute. Letting it go costs nothing of a turn.";

/** What the line of the explosion says of its dice. */
export const beadGrew = (turns: number): string => (turns === 0 ? "" : `The bead had ${turns} turn${turns === 1 ? "" : "s"} to grow: ${turns}d6 more.`);

export const beadBursts = (who: string, near: readonly string[]): string =>
  `Spell. The bead of ${who}'s ${BEAD} explodes${near.length > 0 ? `, with ${near.length === 1 ? near[0] : `${near.slice(0, -1).join(", ")} and ${near.at(-1)}`} in the blast` : ", and nobody is in the blast"}.`;
