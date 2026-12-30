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
import type { CalledOf, FamiliarOf } from "./rulebook-play.ts";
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
  return { of: r.of, form: r.form, ...(r.fey === true ? { fey: true as const } : {}), ...(r.invested === true ? { invested: true as const } : {}) };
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

// ---- a familiar that attacks: Pact of the Chain, and Investment of the Chain Master (docs/rulebook.md R92) --------
//
// classes/warlock/eldritch-invocation-options/pact-of-the-chain: "Additionally, when you take the Attack action, you can
// forgo one of your own attacks to allow your familiar to make one attack of its own with its Reaction."
// classes/warlock/eldritch-invocation-options/investment-of-the-chain-master:
//   "Quick Attack. As a Bonus Action, you can command the familiar to take the Attack action."
//   "Necrotic or Radiant Damage. Whenever the familiar deals Bludgeoning, Piercing, or Slashing damage, you can make it
//   deal Necrotic or Radiant damage instead."
//   "Resistance. When the familiar takes damage, you can take a Reaction to grant it Resistance against that damage."
//
// So a familiar's attack is made in its Warlock's turn and is paid for there: with one attack of their Attack action
// and the familiar's own Reaction, or with their Bonus Action. Which of the two is the Warlock's to choose, a tick.

/** Whether someone has the invocation that gives their familiar more: it needs Pact of the Chain. */
export const hasInvestment = (s: Pick<ClassState, "cls" | "picks"> | null | undefined): boolean => hasChain(s) && (s?.picks?.invocations ?? []).includes("investment-of-the-chain-master");

/**
 * Whether a familiar has what the invocation gives it: "When you cast Find Familiar, you infuse the summoned familiar
 * with a measure of your eldritch power, granting the creature the following benefits." So it was called by a casting
 * made with the invocation, which its sheet says, and whoever it serves has the invocation still.
 */
export const isInvested = (s: Pick<ClassState, "cls" | "picks"> | null | undefined, link: { invested?: true } | null | undefined): boolean => hasInvestment(s) && link?.invested === true;

/** What a Warlock is told whose familiar came before the invocation did. */
export const castAgain = (holder: string, name: string): string => `${name} was called before ${holder} had Investment of the Chain Master. It has what the invocation gives once Find Familiar is cast again.`;

export const QUICK_ATTACK = "quick-attack";
export const CHAIN_DAMAGE = "chain-damage";
export const CHAIN_KINDS = ["Necrotic", "Radiant"] as const;
export type ChainKind = (typeof CHAIN_KINDS)[number];
const BLOWS: readonly string[] = ["Bludgeoning", "Piercing", "Slashing"];
/** Whether damage of this type is what Investment of the Chain Master can turn. */
export const chainTurns = (kind: string): boolean => BLOWS.includes(kind);

/** A tick beside a familiar's attack. It has the shape of a class's own ticks, so a screen draws it as one of them. */
export interface ChainTick {
  id: typeof QUICK_ATTACK | typeof CHAIN_DAMAGE;
  name: string;
  says: string;
  start: boolean;
  kinds?: readonly ChainKind[];
}

/** Whether a tick asked of an attack is one of these, with or without the damage type named after it. */
export const isChainTick = (tick: string): boolean => tick === QUICK_ATTACK || tick === CHAIN_DAMAGE || tick.startsWith(`${CHAIN_DAMAGE}:`);

/** The damage type asked for: "chain-damage:Radiant", or the first when none is named. Nothing when it was not ticked. */
export function chainKind(ticks: readonly string[]): ChainKind | undefined {
  const asked = ticks.find((t) => t === CHAIN_DAMAGE || t.startsWith(`${CHAIN_DAMAGE}:`));
  if (asked === undefined) return undefined;
  return CHAIN_KINDS.find((k) => k === asked.slice(CHAIN_DAMAGE.length + 1)) ?? CHAIN_KINDS[0];
}

/**
 * The ticks a Warlock with Investment of the Chain Master has beside their familiar's attack.
 * `bonus`: their Bonus Action is still there. `attack`: an attack of theirs is left to give up. `kinds`: the damage
 * types of the attack chosen.
 */
export function chainTicks(s: Pick<ClassState, "cls" | "picks"> | null | undefined, link: { invested?: true } | null | undefined, scene: { fighting: boolean; bonus: boolean; attack: boolean; kinds: readonly string[] }): ChainTick[] {
  if (!isInvested(s, link)) return [];
  const out: ChainTick[] = [];
  // Outside a fight there are no turns, and nothing to pay with either way.
  if (scene.fighting && scene.bonus) out.push({ id: QUICK_ATTACK, name: "Quick Attack", says: "For their Bonus Action: the familiar takes the Attack action, and none of their own attacks is given up.", start: !scene.attack });
  if (scene.kinds.some(chainTurns)) out.push({ id: CHAIN_DAMAGE, name: "Necrotic or Radiant", says: "Its Bludgeoning, Piercing or Slashing damage is dealt as this type instead.", start: false, kinds: CHAIN_KINDS });
  return out;
}

/** What is left of somebody's turn, as far as a familiar's attack reads it (src/shared/rulebook-turn.ts). */
interface Purse {
  actions: number;
  attacks: number;
  bonus: boolean;
  reaction: boolean;
}

/**
 * What a familiar's attack costs, and whom: one attack of its Warlock's Attack action and its own Reaction, or their
 * Bonus Action for a Quick Attack. `theirs`: the Warlock's turn; `its`: the familiar's, when it is in the fight.
 * `attacks`: how many the Warlock's Attack action holds, for when this one begins it.
 */
export function chainCost(
  theirs: { left: Purse; mine: boolean },
  its: Purse | null,
  o: { personId: number; name: string; holder: string; invested: boolean; quick: boolean; attacks: number },
): { costs: ("attack" | "bonus")[]; attacks?: number; to?: { personId: number; reaction: true } } | { problem: string } {
  if (!theirs.mine) return { problem: `${o.name} attacks only in ${o.holder}'s own turn, in place of one of their attacks.` };
  if (o.quick) {
    if (!o.invested) return { problem: `${o.holder} has no Investment of the Chain Master to command it with.` };
    return theirs.left.bonus ? { costs: ["bonus"] } : { problem: `${o.holder}'s Bonus Action is used this turn.` };
  }
  if (theirs.left.attacks <= 0 && theirs.left.actions <= 0) return { problem: `There is no attack left in ${o.holder}'s turn to give up for it.` };
  if (its && !its.reaction) return { problem: `${o.name}'s Reaction is used until its next turn begins.` };
  return { costs: ["attack"], ...(theirs.left.attacks > 0 ? {} : { attacks: o.attacks }), to: { personId: o.personId, reaction: true } };
}

/** What the attack's line says of how it came to be made. */
export const chainForgone = (name: string, holder: string): string => `Pact of the Chain: ${name} attacks in place of one of ${holder}'s attacks, with its Reaction.`;
export const chainQuick = (name: string, holder: string): string => `Quick Attack: ${name} attacks on ${holder}'s word, for their Bonus Action.`;
export const chainFree = (name: string, holder: string): string => `Pact of the Chain: ${name} attacks in place of one of ${holder}'s attacks.`;
export const chainTurned = (kind: ChainKind): string => `Investment of the Chain Master: its damage is dealt as ${kind}.`;

/** Why a familiar's attack cannot be pressed now, for the fight's screen. Empty when it can. */
export function chainWhy(theirs: Purse, its: Purse, o: { name: string; holder: string; invested: boolean; attacks: number }): string {
  const way = chainCost({ left: theirs, mine: true }, its, { personId: 0, quick: false, ...o });
  if (!("problem" in way)) return "";
  const quick = chainCost({ left: theirs, mine: true }, its, { personId: 0, quick: true, ...o });
  return "problem" in quick ? way.problem : "";
}

export const CHAIN_RESISTANCE = "chain-resistance";
/** What the Reaction's line says. */
export const chainGuards = (holder: string, name: string): string => `${holder} lends ${name} a measure of their power, and the blow does less harm.`;

/** Whose spirit someone is, read from a kept sheet: one that a spell of the world's own called. */
export function readCalled(raw: unknown): CalledOf | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.of !== "number" || !Number.isInteger(r.of) || r.of < 1 || typeof r.spell !== "string" || r.spell === "" || r.spell.length > 120) return undefined;
  return { of: r.of, spell: r.spell };
}
