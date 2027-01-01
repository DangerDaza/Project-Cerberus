// Being on fire, as the book has it (docs/rulebook.md R219).
//
// rules-glossary/rules-definitions/burning-hazard: "A burning creature or object takes 1d4 Fire damage at the start of
// each of its turns. As an action, you can extinguish fire on yourself by giving yourself the Prone condition and
// rolling on the ground. The fire also goes out if it is doused, submerged, or suffocated."
//
// What a fight keeps of it is "burning" on whoever it is (rulebook-lasting.ts), which ends with the fight. Somebody
// beside them can put it out as well, with an action of their own: the book says what puts a fire out and not who may,
// so that one smothers it with a cloak is theirs to do.

import type { Given } from "./rulebook-lasting.ts";

/** What it does as each of their turns begins. */
export const BURNS = { count: 1, sides: 4, kind: "Fire" } as const;
/** The name its damage goes by, whatever lit them. */
export const BURNING = "Burning";
/** The name its line goes by, and the id it is kept under among the things done with an action (`use.action`). */
export const DOUSE = "Put out the fire";
export const DOUSE_ID = "douse";

export const onFire = (on: readonly Given[], personId: number): boolean => on.some((g) => g.what === "burning" && g.personId === personId);

/** What the button says it does, for the one who burns and for a friend beside them. */
export const douseDoes = (own: boolean): string => (own ? "Their action: down on the ground to roll the fire out. It leaves them Prone" : "Their action, from within 5 feet: smother the flames");
export const douseSays = (who: string, target: string, falls: boolean): string =>
  who === target ? (falls ? `${who} throws themself to the ground and rolls until the fire is out.` : `${who} rolls on the ground until the fire is out.`) : `${who} smothers the flames on ${target}, and the fire is out.`;
export const notBurning = (who: string): string => `${who} is not on fire.`;
