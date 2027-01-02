// The spells that stand between somebody and harm (docs/rulebook.md R168 to R170), and those that take somebody out of
// reach (R172). Each does what its own words say; what is said here once is only who can get at whom.

import { OIL_BURNS } from "./rulebook-carried.ts";
import type { Given, LastingLine } from "./rulebook-lasting.ts";
import { bodyOf, inBodyWhy } from "./rulebook-possess.ts";
import { swallowedIn } from "./rulebook-swallow.ts";

export const DEATH_WARD = "Death Ward";
export const BOND = "Warding Bond";
export const FLAMES = "Fire Shield";
export const AURA = "Holy Aura";
export const UNBOUND = "Freedom of Movement";
export const HOPE = "Beacon of Hope";
export const BANISH = "Banishment";
export const MAZE = "Maze";
export const BLINK = "Blink";
export const SPHERE = "Resilient Sphere";

/** spells/spell-descriptions/warding-bond: "While the target is within 60 feet of you". */
export const BOND_FEET = 60;
/** "it gains a +1 bonus to AC and saving throws". */
export const BOND_PLUS = 1;
/** spells/spell-descriptions/holy-aura: "you emit an aura in a 30-foot Emanation." */
export const AURA_FEET = 30;
/** spells/spell-descriptions/holy-aura: "when a Fiend or an Undead hits an affected creature with a melee attack roll". */
export const AURA_KINDS: readonly string[] = ["Fiend", "Undead"];

/** spells/spell-descriptions/fire-shield: "a warm shield or a chill shield, as you choose." */
export const SHIELDS = ["Warm shield", "Chill shield"] as const;
/** "The warm shield grants you Resistance to Cold damage, and the chill shield grants you Resistance to Fire damage." */
export const shieldKeeps = (word: string): string => (word === SHIELDS[1] ? "Fire" : "Cold");
/** "The attacker takes 2d8 Fire damage from a warm shield or 2d8 Cold damage from a chill shield." */
export const shieldBurns = (word: string): string => (word === SHIELDS[1] ? "Cold" : "Fire");

// ---- what a blow leaves to be settled -----------------------------------------------------------

interface Blow {
  book?: { type: string; personId?: number; taken?: number; ward?: true; kind?: string };
  stood?: { before: { hp?: number; temp?: number }; after: { state: string } };
}
const blows = (l: LastingLine): Blow[] => [l, ...(l.cast?.results ?? []), ...(l.use?.results ?? []), ...(l.rest?.results ?? [])];

/** The damage somebody took in a line, once for each time. */
export const takenIn = (l: LastingLine, personId: number): number[] => blows(l).flatMap((b) => (b.book?.type === "damage" && b.book.personId === personId && (b.book.taken ?? 0) > 0 ? [b.book.taken!] : []));

/** Whether somebody took Fire damage in a line, by itself or beside another kind. */
export function firedOn(l: LastingLine, personId: number): boolean {
  const some = (damage: readonly { kind: string; total: number }[] | undefined): boolean => (damage ?? []).some((d) => d.kind === "Fire" && d.total > 0);
  const taken = (b: Blow): boolean => b.book?.type === "damage" && b.book.personId === personId && (b.book.taken ?? 0) > 0;
  return blows(l).some((b) => taken(b) && b.book?.kind === "Fire") || (taken(l) && l.attack?.targetId === personId && some(l.attack.damage)) || (l.cast?.results ?? []).some((r) => r.targetId === personId && taken(r) && some(r.damage));
}

/** Who hit somebody with a melee attack roll in a line, once for each hit. */
export function meleeOn(l: LastingLine, personId: number): number[] {
  const out: number[] = [];
  if (l.attack?.hit && l.attack.how === "melee" && l.attack.targetId === personId && l.attack.personId !== undefined) out.push(l.attack.personId);
  for (const r of l.cast?.results ?? []) {
    const a = r.attack as { hit?: boolean; how?: string } | undefined;
    if (r.targetId === personId && a?.hit && a.how === "melee") out.push(l.cast!.personId);
  }
  return out;
}

/** Whether a line spent somebody's Death Ward: a blow of it would have brought them down, and left them at 1 Hit Point. */
export const wardSpent = (l: LastingLine, personId: number): boolean => blows(l).some((b) => b.book?.type === "damage" && b.book.personId === personId && b.book.ward === true && b.stood?.after.state === "up" && (b.book.taken ?? 0) - (b.stood.before.temp ?? 0) >= (b.stood.before.hp ?? 0));

/** What a line leaves one of these spells owing: the damage its caster takes as well, or whoever struck by hand and has not had the answer yet. */
export const owesFor = (g: Given, l: LastingLine): number[] => (g.what === "bonded" ? takenIn(l, g.personId) : g.shares ? takenIn(l, g.by) : g.what === "flames" || g.what === "hallowed" || g.what === "barbed" ? meleeOn(l, g.personId) : g.what === "oiled" && firedOn(l, g.personId) ? [OIL_BURNS] : []);

/** The bond between two is over for each of them when either is in a new one: "It also ends if the spell is cast again on either of the connected creatures." */
export const bondShared = (a: Given, b: Given): boolean => a.what === "bonded" && b.what === "bonded" && [a.by, a.personId].some((x) => x === b.by || x === b.personId);

// ---- what they do to a roll ---------------------------------------------------------------------

const has = (on: readonly Given[], what: Given["what"], personId: number): Given | undefined => on.find((g) => g.what === what && g.personId === personId);

export const bondOf = (on: readonly Given[], personId: number): Given | undefined => has(on, "bonded", personId);
export const hopeOf = (on: readonly Given[], personId: number): Given | undefined => has(on, "hopeful", personId);
export const unboundOf = (on: readonly Given[], personId: number): Given | undefined => has(on, "unbound", personId);

/** spells/spell-descriptions/beacon-of-hope: "regains the maximum number of Hit Points possible from any healing." What the dice that fell are short of that. */
export const hopeMore = (on: readonly Given[], personId: number, dice: readonly number[], sides: number): number => (hopeOf(on, personId) ? Math.max(0, dice.length * sides - dice.reduce((a, b) => a + b, 0)) : 0);
export const hopeWhy = (who: string): string => `${HOPE}: every healing die counts as its highest number for ${who}.`;

// ---- who can get at whom ------------------------------------------------------------------------

export const goneFrom = (on: readonly Given[], personId: number): Given | undefined => has(on, "gone", personId);
export const enclosedIn = (on: readonly Given[], personId: number): Given | undefined => has(on, "enclosed", personId);

/** Whether that is the Ethereal Plane, which lies over this one: a Blink, or a Phase Spider's Ethereal Jaunt (docs/rulebook.md R256). */
const ethereal = (g: Pick<Given, "source" | "word"> | undefined): boolean => g?.source === BLINK || g?.word === ETHEREAL;
/** What "gone" says of whoever went there by themselves, and walks there as they like. */
export const ETHEREAL = "ethereal";
export const walksThere = (on: readonly Given[], personId: number): boolean => goneFrom(on, personId)?.word === ETHEREAL;
/** "is in the Ethereal Plane": where somebody who is gone is. */
export const whereGone = ({ source, word }: Pick<Given, "source" | "word">): string => (ethereal({ source, word }) ? "in the Ethereal Plane" : source === MAZE ? "lost in a maze on another plane" : "on another plane");

/**
 * Why nothing somebody does gets to somebody else, or nothing said when it does. Whoever is on another plane can neither
 * touch nor be touched, unless both are in the Ethereal Plane; and "Nothing [...] can pass through the barrier, in
 * or out" of a Resilient Sphere. Whoever has been swallowed "has Total Cover against attacks and other effects outside
 * the toad" (docs/rulebook.md R234): they are in reach of whoever else is in there, and have the one that did it in
 * theirs. `undead`: what it is done with is meant for the Undead, which gets at a ghost in somebody's body.
 */
export function outOfReach(on: readonly Given[], by: { id: number; name: string }, target: { id: number; name: string }, undead = false): string {
  if (by.id === target.id) return "";
  // Whoever is in somebody's body is as far off as that body is, and nothing gets at them in there (docs/rulebook.md R276).
  const [mine, theirs] = [bodyOf(on, by.id), bodyOf(on, target.id)];
  if (theirs && !undead) return inBodyWhy(target.name, theirs.who);
  if (mine || theirs) return outOfReach(on, { id: mine?.personId ?? by.id, name: by.name }, { id: theirs?.personId ?? target.id, name: target.name });
  const [away, off] = [goneFrom(on, by.id), goneFrom(on, target.id)];
  if (off && !(ethereal(away) && ethereal(off))) return `${target.name} is ${whereGone(off)}, and nothing done here gets there (${off.source}).`;
  if (away && !off) return `${by.name} is ${whereGone(away)}, and nothing done there gets here (${away.source}).`;
  const [into, other] = [swallowedIn(on, by.id), swallowedIn(on, target.id)];
  if (other && into?.by !== other.by) return `${target.name} has been ${taken(other)}, and nothing outside gets to them.`;
  if (into && !other && into.by !== target.id) return `${by.name} has been ${taken(into)}, and gets at nothing outside.`;
  if (enclosedIn(on, by.id)) return `${by.name} is inside a ${SPHERE}, and nothing passes through it.`;
  if (enclosedIn(on, target.id)) return `${target.name} is inside a ${SPHERE}, and nothing passes through it.`;
  return "";
}

/** How they came to be inside, in a word. */
const taken = (g: Given | undefined): string => (g?.breaks !== undefined ? "engulfed" : "swallowed");

/** Whether what happens around somebody passes them by: a spell's area, or a blow of the fight they were taken from. */
export const outside = (on: readonly Given[], personId: number): boolean => !!goneFrom(on, personId) || !!enclosedIn(on, personId) || !!swallowedIn(on, personId) || !!bodyOf(on, personId);
/** What has them out of reach of it, in a word or two. */
export const outsideWhy = (on: readonly Given[], personId: number): string => (goneFrom(on, personId) ?? enclosedIn(on, personId) ?? bodyOf(on, personId))?.source ?? `they have been ${taken(swallowedIn(on, personId))}`;

// ---- what the form says, and what the lines say --------------------------------------------------

export const WARD_KEEPS = "The first time in 8 hours that damage would bring them to 0 Hit Points, they are left with 1, and the spell ends. So does something that would kill them outright without damage: it does nothing to them, and the spell ends.";
export const BOND_KEEPS = "For an hour the target has +1 to Armor Class and saving throws and Resistance to all damage, and whenever they take damage its caster takes as much. It ends when its caster is down, when the two are more than 60 feet apart on a map, and when it is cast again on either of them.";
export const FLAMES_KEEPS = "For 10 minutes a warm shield gives its caster Resistance to Cold damage, and a chill shield Resistance to Fire damage. Whoever hits them with a melee attack roll from within 5 feet takes 2d8 Fire damage from a warm shield, or 2d8 Cold damage from a chill one.";
export const AURA_KEEPS = "While Holy Aura is held, for a minute at most, its caster and whoever they name have Advantage on all saving throws, and attack rolls against them have Disadvantage. A Fiend or an Undead that hits one of them with a melee attack roll makes a Constitution saving throw, and is Blinded until its next turn ends when it fails. On a map it holds within 30 feet of its caster.";
export const UNBOUND_KEEPS = "For an hour Difficult Terrain costs the target nothing more, no spell slows them, and none leaves them Paralyzed or Restrained. They swim as fast as they walk. A grip on them is got out of with 5 feet of movement, and no roll.";
export const HOPE_KEEPS = "While Beacon of Hope is held, for a minute at most, each target has Advantage on Wisdom saving throws and Death Saving Throws, and every die that heals them counts as its highest number.";
export const BANISH_KEEPS = "Whoever fails is on another plane, Incapacitated, while Banishment is held: nothing gets at them, and they at nobody. They come back when it ends. An Aberration, a Celestial, an Elemental, a Fey or a Fiend does not, when it was held for the whole minute.";
export const MAZE_KEEPS = "The target is in a maze on another plane while Maze is held, for 10 minutes at most: nothing gets at them, and they at nobody. On their turn they can take a Study action, an Intelligence (Investigation) check against 20, and a success ends the spell.";
export const BLINK_KEEPS = "As each of its caster's turns ends, the app throws a d6. On a 4 or higher they are in the Ethereal Plane until their next turn begins: nothing gets at them.";
export const SPHERE_KEEPS = "Whoever fails is shut in a sphere while Resilient Sphere is held, for a minute at most: nothing gets in to them or out from them.";

export const wardSays = (who: string): string => `${DEATH_WARD} keeps ${who} alive: what would have killed them outright does nothing, and the spell ends.`;
export const bondSays = (who: string): string => `The bond has ${who} take the same harm.`;
export const bondOver = (target: string, by: string): string => `${target} and ${by} are more than ${BOND_FEET} feet apart: ${BOND} ends.`;
export const flamesSay = (who: string, attacker: string, kind: string): string => `The ${kind === "Cold" ? "chill" : "warm"} flames around ${who} erupt at ${attacker}.`;
export const auraSays = (attacker: string, who: string): string => `${attacker} struck ${who} inside ${AURA}, and light flares in their eyes.`;
export const blinkSays = (who: string, die: number): string => `${BLINK}: a d6 as ${who}'s turn ends, a ${die}. ${die >= 4 ? `${who} vanishes into the Ethereal Plane until their next turn begins.` : `${who} stays.`}`;
export const slipSays = (who: string, from: string): string => `${who} slips out of ${from}'s grip: ${UNBOUND}, for 5 feet of movement.`;
export const SLIP_FEET = 5;
