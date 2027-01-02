// A hag's Coven Magic (docs/rulebook.md R277). Her stat block has it among her Traits: "While within 30 feet of at least
// two hag allies, the hag can cast one of the following spells, requiring no Material components, using the spell's normal
// casting time, and using Intelligence as the spellcasting ability". Each goes on her sheet as a spell cast once a day,
// with the ability it is cast with (`SheetSpell.coven`).

import type { Ability, RuleStatBlock } from "./rulebook.ts";

export const COVEN = "Coven Magic";
export const FEET_OF_COVEN = 30;
export const HAGS_OF_COVEN = 2;

const SAID =
  /^While within 30 feet of at least two hag allies, the \w+ can cast one of the following spells, requiring no Material components, using the spell's normal casting time, and using (\w+) as the spellcasting ability \(spell save DC \d+\): (.+?)\. The \w+ must finish a Long Rest before using this trait to cast that spell again\.$/;

/** The spells a stat block gives her with two others of her kind, and the ability they are cast with. Nothing for a creature with none. */
export function covenFromStatBlock(block: Pick<RuleStatBlock, "sections">, abilityFrom: (word: string) => Ability | undefined): { ability: Ability; spells: string[] } | undefined {
  const entry = block.sections.find((s) => s.title === "Traits")?.entries.find((e) => e.name === COVEN);
  const said = SAID.exec(entry?.text.replace(/\u2019/g, "'").trim() ?? "");
  const ability = abilityFrom(said?.[1] ?? "");
  const spells = [...(said?.[2] ?? "").matchAll(/\*([^*]+)\*/g)].map((m) => m[1]!.trim());
  return ability && spells.length > 0 ? { ability, spells } : undefined;
}

/** Whether somebody's sheet has any of it: whoever does is a hag, and one that the others count. */
export const inCoven = (casting: { spells: readonly { coven?: Ability }[] } | undefined): boolean => casting?.spells.some((s) => s.coven !== undefined) === true;

/** Why she casts none of it, with so many others of her kind about her. */
export const covenSays = (who: string, others: number, fight: boolean): string =>
  `${COVEN} takes two other hags ${fight ? `on ${who}'s side within ${FEET_OF_COVEN} feet` : `with ${who}`}, and there is ${others === 0 ? "none" : "only one"}.`;

/** What a sheet says of a spell of it. */
export const COVEN_SHEET = `${COVEN}: once a day, with two other hags within ${FEET_OF_COVEN} feet`;
