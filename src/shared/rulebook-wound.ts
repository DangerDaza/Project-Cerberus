// The wound a devil leaves, which goes on bleeding (docs/rulebook.md R262).
//
// monsters-a-z/bearded-devil: "While wounded, the target loses 5 (1d10) Hit Points at the start of each of its turns.
// The wound closes after 1 minute, after a spell restores Hit Points to the target, or after the target or a creature
// within 5 feet of it takes an action to stanch the wound, doing so by succeeding on a DC 12 Wisdom (Medicine) check."
//
// A fight keeps it as "bleeding" on whoever has it (rulebook-lasting.ts). What they lose is no damage: nothing resists
// it, Temporary Hit Points don't take it, and nobody's Concentration is put to the test by it.

import type { Given } from "./rulebook-lasting.ts";

/** The name its loss goes by, whoever opened it. */
export const WOUND = "Infernal wound";
/** The name of what closes it by hand, and the id that is kept under among the things done with an action. */
export const STANCH = "Stanch the wound";
export const STANCH_ID = "stanch";

export const woundOn = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "bleeding" && g.personId === personId);

/** What the button says it does, for the one who bleeds and for a friend beside them. */
export const stanchDoes = (dc: number, own: boolean): string => `Their action${own ? "" : ", from within 5 feet"}: a Wisdom (Medicine) check against ${dc} closes the wound`;
export const stanchSays = (who: string, target: string, closed: boolean): string =>
  who === target ? (closed ? `${who} closes the wound, and it bleeds no more.` : `${who} cannot close the wound, and it bleeds on.`) : closed ? `${who} closes the wound on ${target}, and it bleeds no more.` : `${who} cannot close the wound on ${target}, and it bleeds on.`;
export const noWound = (who: string): string => `${who} has no wound that has to be stanched.`;
/** What is said as it opens. */
export const woundSays = (who: string): string => `The wound on ${who} will not close, and bleeds as each of their turns begins.`;
export const woundedAlready = (who: string): string => `${who} bleeds from such a wound already.`;
