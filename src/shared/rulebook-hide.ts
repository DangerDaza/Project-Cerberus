// The Hide action for everyone in a fight (docs/rulebook.md R143).
//
// rules-glossary/rules-definitions/hide-action: "With the Hide action, you try to hide yourself. To do so, you must
// succeed on a DC 15 Dexterity (Stealth) check while you're Heavily Obscured or behind Three-Quarters Cover or Total
// Cover, and you must be out of any enemy's line of sight". "You stop being hidden immediately after any of the
// following occurs: you make a sound louder than a whisper, an enemy finds you, you make an attack roll, or you cast a
// spell with a Verbal component."
//
// Who is hidden is read back from the lines, like everything a fight keeps (rulebook-tell.ts): a line of something
// done whose `what` is "Hide" and whose check succeeded. A Rogue's Cunning Action writes the same for a Bonus Action.

import type { Cost, TurnLeft } from "./rulebook-turn.ts";

/** The name its line goes by, and what the stance reads (`use.what`). */
export const HIDE = "Hide";
/** What its line calls itself, among the things done with an action (`use.action`). */
export const HIDE_ID = "hide";
/** "a DC 15 Dexterity (Stealth) check". */
export const HIDE_DC = 15;
/** What the button on the fight's screen says it takes. */
export const hideDoes = (cost: Cost | ""): string => `${cost === "" ? "At the end of their prowl, for nothing more" : cost === "bonus" ? "Their Bonus Action" : "Their action"}: a Dexterity (Stealth) check against 15. Hidden, their next attack has Advantage and attacks against them have Disadvantage`;
/**
 * What hiding takes of a turn. `quick`: a stat block's Nimble Escape or its like takes it as a Bonus Action
 * (docs/rulebook.md R227). spells/spell-descriptions/haste: "That action can be used to take only the Attack (one attack
 * only), Dash, Disengage, Hide, or Utilize action." With their own action gone, hiding takes that one. "At the end of this
 * movement, the weretiger can take the Hide action": nothing more than the Prowl took (docs/rulebook.md R257).
 */
export const hideCost = (left: Pick<TurnLeft, "actions" | "bonus" | "haste" | "prowls">, quick: boolean): Cost | "" => (left.prowls ? "" : quick && left.bonus ? "bonus" : left.actions <= 0 && left.haste ? "haste" : "action");

/** The line it writes, before the check and after it. */
export const hideTries = (who: string): string => `${who} tries to slip out of sight.`;
export const hideCame = (who: string, success: boolean): string => (success ? `${who} is out of sight, and nobody against them knows quite where.` : `${who} is still seen.`);

/** "while you're Heavily Obscured or behind Three-Quarters Cover or Total Cover, and you must be out of any enemy's line of sight". */
export const hideNowhere = (who: string): string =>
  `${who} has nowhere to hide: it takes three-quarters cover from every enemy, or fog or darkness that none of them sees into. Tell the narrator where they go first.`;

export const hideAlready = (who: string): string => `${who} is hidden already.`;
