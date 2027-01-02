// What a stat block puts about itself and keeps up with Concentration, and that is no spell: a Darkmantle's Darkness
// Aura and a Will-o'-Wisp's Vanish (docs/rulebook.md R249). Neither asks for a saving throw, so neither is among the
// actions of rulebook-acts.ts. They are kept on the sheet beside those, by their words, and share what those have: the
// button, what a turn pays for it, and how often.
//
// Pure.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";
import type { Given } from "./rulebook-lasting.ts";

export type Veiling =
  /** Magical Darkness this far around them, which goes where they go. */
  | { is: "darkens"; feet: number }
  /** They are Invisible until they attack, or use this other thing of theirs. `light`: the light they give is not seen either. */
  | { is: "vanishes"; spoils: string; light?: true };

export interface Veil {
  /** Its name, without how often it can be used. */
  name: string;
  /** It takes a Bonus Action, and the action otherwise. */
  bonus?: true;
  limit?: ActLimit;
  does: Veiling;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";

const READS: readonly { says: RegExp; reads: (m: RegExpExecArray) => Veiling }[] = [
  // monsters-a-z/darkmantle
  {
    says: new RegExp(`^Magical Darkness fills a (\\d+)-foot Emanation originating from the (${IT})\\. This effect lasts while the \\2 maintains Concentration on it, up to \\d+ minutes\\. Darkvision can't penetrate this area, and no light can illuminate it\\.$`),
    reads: (m) => ({ is: "darkens", feet: Number(m[1]) }),
  },
  // monsters-a-z/will-o-wisp
  {
    says: new RegExp(`^The (${IT})( and its light)? (?:have|has) the Invisible condition until the \\1's Concentration ends on this effect, which ends early immediately after the \\1 makes an attack roll or uses ([\\w ]+)\\.$`),
    reads: (m) => ({ is: "vanishes", spoils: m[3]!, ...(m[2] ? { light: true as const } : {}) }),
  },
];

/** Reads one of them, or nothing for any other action. */
export function readVeil(act: ActWords): Veil | undefined {
  if (act.reaction || act.trait || act.legend) return undefined;
  const text = words(act.text);
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    if (m) return { ...limitOf(act.name), ...(act.bonus ? { bonus: true as const } : {}), does: reads(m), text };
  }
  return undefined;
}

const known = new Map<string, Veil | undefined>();
/** Those of a sheet. Read once for each, since a fight asks often. */
export function veilsOf(sheet: { acts?: readonly ActWords[] }): Veil[] {
  return (sheet.acts ?? []).flatMap((a) => {
    const key = `${a.bonus ? "bonus/" : ""}${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readVeil(a));
    return known.get(key) ?? [];
  });
}

/** Whether somebody has one of theirs about them now. */
export const veiledBy = (on: readonly Given[], personId: number, veil: Pick<Veil, "name">): boolean => on.some((g) => g.by === personId && g.source === veil.name && (g.what === "lays" || g.what === "within" || g.what === "invisible"));

/** "The wisp and its light have the Invisible condition": whether the light somebody gives by themselves is not seen now. */
export const veilsLight = (sheet: { acts?: readonly ActWords[] }, on: readonly Given[], personId: number): boolean =>
  veilsOf(sheet).some((v) => v.does.is === "vanishes" && v.does.light === true && on.some((g) => g.what === "invisible" && g.personId === personId && g.source === v.name));

/** What the line of it says. */
export const veilSays = (who: string, does: Veiling): string => (does.is === "darkens" ? `Darkness spreads from ${who}, and goes along with them.` : `${who} is gone from sight${does.light ? ", and their light with them" : ""}.`);
