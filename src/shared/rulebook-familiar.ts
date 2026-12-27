// Playing by the rule book, the Full way: a familiar (docs/rulebook.md R91).
//
// spells/spell-descriptions/find-familiar: "You gain the service of a familiar, a spirit that takes an animal form you
// choose". Here a familiar is a person of the world like any other: it is in the scene, it has the chosen form's stat
// block for a sheet, it is hurt and healed. What makes it a familiar is one line on that sheet, saying whose it is and
// which form it has. Everything the spell says of it is read from that line:
//
// - "You can't have more than one familiar at a time. If you cast this spell while you have a familiar, you instead
//   cause it to adopt a new eligible form." The same person, with another stat block.
// - "A familiar can't attack, but it can take other actions as normal."
// - "When the familiar drops to 0 Hit Points, it disappears. It reappears after you cast this spell again."
//
// Pure rules, with no server and no screen in them.

import type { ClassState } from "./rulebook-classes.ts";
import type { FamiliarOf } from "./rulebook-play.ts";
import { BEASTS } from "./rulebook-shape.ts";

export const FIND_FAMILIAR = "Find Familiar";
export const isFamiliarSpell = (name: string): boolean => name.trim().toLowerCase() === FIND_FAMILIAR.toLowerCase();

/** A form a familiar can take: one of the rule book's stat blocks. */
export interface FamiliarForm {
  /** Its stat block in the rule book. */
  id: string;
  name: string;
}

/** The forms the spell names, in its own order. */
const NAMED = ["Bat", "Cat", "Frog", "Hawk", "Lizard", "Octopus", "Owl", "Rat", "Raven", "Spider", "Weasel"];

/**
 * "an animal form you choose: Bat, Cat, Frog, Hawk, Lizard, Octopus, Owl, Rat, Raven, Spider, Weasel, or another Beast
 * that has a Challenge Rating of 0." The eleven it names come first, then every other Beast of that Challenge Rating
 * the rule book prints, by name.
 */
export const FAMILIAR_FORMS: readonly FamiliarForm[] = (() => {
  const zero = BEASTS.filter((b) => b.value === 0);
  const named = NAMED.flatMap((name) => zero.filter((b) => b.name === name));
  const others = zero.filter((b) => !NAMED.includes(b.name)).sort((a, b) => a.name.localeCompare(b.name));
  return [...named, ...others].map((b) => ({ id: b.id, name: b.name }));
})();

/**
 * classes/warlock/eldritch-invocation-options/pact-of-the-chain: "you choose one of the normal forms for your familiar
 * or one of the following special forms: Imp, Pseudodragon, Quasit, Skeleton, Sphinx of Wonder, Sprite, or Venomous
 * Snake".
 */
export const CHAIN_FORMS: readonly FamiliarForm[] = [
  { id: "creature:imp", name: "Imp" },
  { id: "creature:pseudodragon", name: "Pseudodragon" },
  { id: "creature:quasit", name: "Quasit" },
  { id: "creature:skeleton", name: "Skeleton" },
  { id: "creature:sphinx-of-wonder", name: "Sphinx of Wonder" },
  { id: "creature:sprite", name: "Sprite" },
  { id: "creature:venomous-snake", name: "Venomous Snake" },
];

/** Whether someone's class has made the pact that gives the special forms. */
export const hasChain = (s: Pick<ClassState, "cls" | "picks"> | null | undefined): boolean => /^(?:class:)?warlock$/i.test((s?.cls ?? "").trim()) && (s?.picks?.invocations ?? []).includes("pact-of-the-chain");

/** The forms someone can give their familiar: the special ones last, for whoever has Pact of the Chain. */
export const familiarForms = (s: Pick<ClassState, "cls" | "picks"> | null | undefined): FamiliarForm[] => [...FAMILIAR_FORMS, ...(hasChain(s) ? CHAIN_FORMS : [])];

/** The form asked for, by its name or its stat block, among those someone can choose. */
export function formAsked(s: Pick<ClassState, "cls" | "picks"> | null | undefined, asked: unknown): FamiliarForm | undefined {
  const want = typeof asked === "string" ? asked.trim().toLowerCase() : "";
  return want === "" ? undefined : familiarForms(s).find((f) => f.name.toLowerCase() === want || f.id === want);
}

/**
 * How long the casting takes them. Pact of the Chain: "You learn the Find Familiar spell and can cast it as a Magic
 * action without expending a spell slot." For anyone else it is the spell's own hour.
 */
export const familiarTime = (s: Pick<ClassState, "cls" | "picks"> | null | undefined, printed: string): string => (hasChain(s) ? "Action" : printed);

/** What is kept of it on a sheet, read from outside. */
export function readFamiliar(raw: unknown): FamiliarOf | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.of !== "number" || !Number.isInteger(r.of) || r.of < 1 || typeof r.form !== "string" || !/^creature:[a-z0-9][a-z0-9-]{0,47}$/.test(r.form)) return undefined;
  return { of: r.of, form: r.form, ...(r.fey === true ? { fey: true as const } : {}) };
}

// ---- the words --------------------------------------------------------------------------------

const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

/** What the familiar of someone is called. */
export const familiarName = (holder: string): string => `${holder}'s familiar`;

/** The line the narrator is told of it, in the story's own words and none of the game's. */
export const familiarSummary = (form: string, holder: string): string => `A familiar: a spirit in the shape of ${aOr(form.toLowerCase())}, which serves ${holder} and does as they say.`;

/** "A familiar can't attack, but it can take other actions as normal." */
export const noAttack = (name: string): string => `${name} makes no attack: a familiar can't attack, but it can take other actions as normal.`;

/** What its turn comes to when the app plays it: it makes no attack. The turn's line adds that it guards itself. */
export const familiarGuards = (name: string): string => `${name} makes no attack: a familiar can't.`;

/** What the line of a casting says of its coming. */
export function familiarComes(o: { holder: string; name: string; form: string; how: "new" | "changed" | "back" | "same" }): string {
  const shape = aOr(o.form.toLowerCase());
  if (o.how === "changed") return `${o.name} takes a new form: ${shape}.`;
  if (o.how === "back") return `${o.name} is there again, whole, in the form of ${shape}.`;
  if (o.how === "same") return `${o.name} is with ${o.holder} already, and keeps the form of ${shape}.`;
  return `A spirit answers ${o.holder} and takes the form of ${shape}: ${o.name}.`;
}

/** classes/druid/druid-class-features/level-2-wild-companion: "the familiar is Fey and disappears when you finish a Long Rest." What the rest's line says of it. */
export const familiarFades = (name: string): string => `${name} fades as the rest ends: a spirit called that way stays no longer.`;

/** What the narrator is told of a familiar that was brought to 0 Hit Points. */
export const familiarGone = (holder: string): string => `gone. The spirit vanished when it was struck down, and is not here until ${holder} calls it again`;
