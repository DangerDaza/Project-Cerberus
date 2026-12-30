// What kind of creature somebody is, and the spells that are for one kind only (docs/rulebook.md R128).
//
// rules-glossary/rules-definitions/creature-type: "Every creature, including every player character, has a tag in the
// rules that identifies the type of creature it is. Most player characters are of the Humanoid type." And: "The types
// don't have rules themselves, but some rules in the game affect creatures of certain types in different ways."
//
// A sheet taken from a stat block brings the stat block's own. A character is a Humanoid: "Every species in
// 'Character Origins' is Humanoid" (character-origins/character-species/parts-of-a-species/creature-type). Somebody
// with no sheet, or one written by hand that does not say, is taken as a Humanoid too: the people of a world are
// people. A sheet's page can say otherwise.

import { ownDoes } from "./rulebook-own-now.ts";
import type { CreatureSize, Sheet } from "./rulebook-play.ts";

/** The game's creature types, in the book's order. */
export const CREATURE_KINDS = ["Aberration", "Beast", "Celestial", "Construct", "Dragon", "Elemental", "Fey", "Fiend", "Giant", "Humanoid", "Monstrosity", "Ooze", "Plant", "Undead"] as const;
export type CreatureKind = (typeof CREATURE_KINDS)[number];

/** A kind as a sheet keeps it: one of the book's own words, or nothing. */
export const readKind = (raw: unknown): CreatureKind | undefined => CREATURE_KINDS.find((k) => k === raw);

/**
 * The kind a stat block's type names: "Fiend" of "Fiend (Devil)", "Beast" of "Swarm of Tiny Beasts". Where the book
 * leaves a choice ("Celestial, Fey, or Fiend (Your Choice)") the first is taken, and the sheet's page changes it.
 */
export function kindFrom(type: string | undefined): CreatureKind | undefined {
  let best: { at: number; kind: CreatureKind } | undefined;
  for (const kind of CREATURE_KINDS) {
    const found = new RegExp(`\\b${kind}s?\\b`).exec(type ?? "");
    if (found && (!best || found.index < best.at)) best = { at: found.index, kind };
  }
  return best?.kind;
}

/** spells/spell-descriptions/find-familiar: "it is a Celestial, Fey, or Fiend (your choice) instead of a Beast". */
export const SPIRIT_KINDS: readonly CreatureKind[] = ["Celestial", "Fey", "Fiend"];
export const spiritKind = (kind: CreatureKind | undefined): CreatureKind | undefined => (kind && SPIRIT_KINDS.includes(kind) ? kind : undefined);

/**
 * What kind of creature a sheet is of, as far as the app knows. Nothing for a sheet that was taken from a stat block
 * before a sheet kept its kind, and for a subclass's companion, whose file does not say: of those the app does not
 * know, and holds nobody to what it does not know.
 */
export function kindOf(sheet: Pick<Sheet, "kind" | "familiar" | "companion" | "challenge"> | undefined): CreatureKind | undefined {
  if (!sheet) return "Humanoid";
  // A familiar is a spirit whatever form it has, and a Fey where its caster did not say.
  if (sheet.familiar) return spiritKind(sheet.kind) ?? "Fey";
  if (sheet.kind) return sheet.kind;
  if (sheet.challenge || sheet.companion) return undefined;
  return "Humanoid";
}

/** spells/spell-descriptions/protection-from-evil-and-good: "protected against creatures that are Aberrations, Celestials, Elementals, Fey, Fiends, or Undead". */
export const GUARDED_KINDS: readonly CreatureKind[] = ["Aberration", "Celestial", "Elemental", "Fey", "Fiend", "Undead"];

/** Whether what a sheet is of is known from the sheet itself, and is not only what somebody is taken as. */
export const kindSaid = (sheet: Pick<Sheet, "kind" | "familiar"> | undefined): boolean => sheet?.kind !== undefined || sheet?.familiar !== undefined;

/** A spell that is for some kinds of creature only, or not for some. */
export interface KindRule {
  /** The kinds it is for. */
  only?: readonly CreatureKind[];
  /** The kinds it is not for. */
  never?: readonly CreatureKind[];
  /** "A Tiny Beast": it is for a creature of that size alone. */
  tiny?: true;
}

/**
 * The spells whose own words choose a kind of creature. Each is held against its sentence in the book by
 * tests/unit/rulebook-kind.test.ts.
 */
export const KIND_SPELLS: Readonly<Record<string, KindRule>> = {
  // Level 1.
  "Animal Friendship": { only: ["Beast"] },
  "Charm Person": { only: ["Humanoid"] },
  // Level 2.
  "Animal Messenger": { only: ["Beast"], tiny: true },
  "Calm Emotions": { only: ["Humanoid"] },
  "Hold Person": { only: ["Humanoid"] },
  // Level 4 and above.
  "Dominate Beast": { only: ["Beast"] },
  "Dominate Person": { only: ["Humanoid"] },
  "Planar Binding": { only: ["Celestial", "Elemental", "Fey", "Fiend"] },
  "Reincarnate": { only: ["Humanoid"] },
  "Raise Dead": { never: ["Undead"] },
  "Resurrection": { never: ["Undead"] },
};

/** What a spell asks of the kind of creature it is cast at, if anything. */
export const kindRule = (spell: string): KindRule | undefined => KIND_SPELLS[spell.replace(/\u2019/g, "'")] ?? ownDoes(spell)?.kinds;

/** "a Humanoid", "an Undead". */
export const aKind = (kind: CreatureKind): string => `${/^[AEIOU]/.test(kind) ? "an" : "a"} ${kind}`;

/** "a Humanoid", "a Celestial, an Elemental, a Fey or a Fiend". */
function kindsWords(kinds: readonly CreatureKind[], tiny = false): string {
  const each = kinds.map((k) => (tiny ? `a Tiny ${k}` : aKind(k)));
  return each.length <= 1 ? (each[0] ?? "") : `${each.slice(0, -1).join(", ")} or ${each.at(-1)}`;
}

/** Where a kind that is only taken for granted is changed. */
export const KIND_FIELD = "Kind of creature";

/**
 * Why a spell is not cast at somebody, or nothing when it may be. `said`: whether their sheet says their kind itself;
 * when it is only what they are taken as, the refusal says where to change it. Somebody whose kind the app does not
 * know is refused nothing.
 */
export function wrongKind(spell: string, rule: KindRule, who: string, kind: CreatureKind | undefined, said: boolean, size?: CreatureSize): string {
  if (!kind) return "";
  const mend = said ? "" : ` Their sheet does not say what they are, and anyone it does not say of is taken as a Humanoid: "${KIND_FIELD}" on their sheet changes it.`;
  if (rule.only && !rule.only.includes(kind)) return `${spell} is for ${kindsWords(rule.only, rule.tiny)}, and ${who} is ${aKind(kind)}.${mend}`;
  if (rule.never?.includes(kind)) return `${spell} is not for ${aKind(kind)}, and ${who} is one.`;
  if (rule.tiny && size && size !== "tiny") return `${spell} is for ${kindsWords(rule.only ?? [], true)}, and ${who} is ${size[0]!.toUpperCase()}${size.slice(1)}.`;
  return "";
}

/** A saving throw against a spell that goes by the kind of creature that makes it. */
export interface KindSave {
  kinds: readonly CreatureKind[];
  /** `worse`: it is made with Disadvantage. `fails`: no roll, it fails. */
  how: "worse" | "fails" | "succeeds";
  /** What is said beside the roll. */
  why: string;
}

/** Each is held against its sentence in the book by tests/unit/rulebook-kinds-asked.test.ts. */
export const KIND_SAVES: Readonly<Record<string, KindSave>> = {
  // spells/spell-descriptions/shatter: "A Construct has Disadvantage on the save."
  Shatter: { kinds: ["Construct"], how: "worse", why: "Shatter: Disadvantage for a Construct." },
  // spells/spell-descriptions/blight: "A Plant creature automatically fails the save."
  Blight: { kinds: ["Plant"], how: "fails", why: "Blight: a Plant fails without a roll." },
  // spells/spell-descriptions/flesh-to-stone: "Constructs automatically succeed on the save."
  "Flesh to Stone": { kinds: ["Construct"], how: "succeeds", why: "Flesh to Stone: a Construct succeeds without a roll." },
};

/** What a spell's words make of the saving throw of a creature of this kind, if anything. One whose kind is not known is held to nothing. */
export function kindSave(spell: string, kind: CreatureKind | undefined): KindSave | undefined {
  const but = ownDoes(spell)?.safe?.but;
  if (but && kind) return but.includes(kind) ? undefined : { kinds: [kind], how: "succeeds", why: `${spell}: ${aKind(kind)[0]!.toUpperCase()}${aKind(kind).slice(1)} succeeds without a roll.` };
  const rule = KIND_SAVES[spell];
  return rule && kind && rule.kinds.includes(kind) ? rule : undefined;
}

/** Turn Undead: "Each Undead of your choice within 30 feet of you must make a Wisdom saving throw." */
export const TURNED: KindRule = { only: ["Undead"] };
/** What the form of Turn Undead says where nobody can be ticked. */
export const NONE_TURNED = `Nobody here is an Undead by their sheet: "${KIND_FIELD}" on a sheet says what somebody is.`;
/** Divine Sense: "you can open your awareness to detect Celestials, Fiends, and Undead". */
export const SENSED: readonly CreatureKind[] = ["Celestial", "Fiend", "Undead"];

/** What the form of such a spell says before it is cast. */
export function kindKeeps(rule: KindRule): string {
  if (rule.only) return `It is for ${kindsWords(rule.only, rule.tiny)}: not cast at any other kind of creature.`;
  return `It is not for ${kindsWords(rule.never ?? [])}.`;
}

/** What the sheet's page says beside the choice. */
export const KIND_HINT =
  "What the rule book counts them as: a spell for one kind only, such as Hold Person for a Humanoid, is not cast at another. A sheet taken from a stat block brings its own. Not said, a character and anyone without a Challenge Rating is taken as a Humanoid.";
