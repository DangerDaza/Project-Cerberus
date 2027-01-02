// Monsters that swallow somebody whole (docs/rulebook.md R234): a Giant Toad and a Giant Frog, and the Behir, the
// Kraken, the Purple Worm, the Remorhaz and the Tarrasque.
//
// What an action says of it is read in rulebook-acts.ts, in the words of this file. What it leaves lasts like everything
// else a fight leaves on somebody (rulebook-lasting.ts): "swallowed" on whoever is inside, and Blinded and Restrained with
// it for as long. Who can get at whom meanwhile is asked where it always is (rulebook-wards.ts), and on a map whoever is
// inside stands where the one that swallowed them does (rulebook-board.ts).
//
// Pure. src/server/rulebook/swallow.ts does what comes as turns begin and end, and how they get out.

import type { DamagePart } from "./rulebook-attack.ts";
import type { Given, GivenCondition } from "./rulebook-lasting.ts";
import type { CreatureSize } from "./rulebook-play.ts";

/** What being swallowed by somebody is, as their action says it. */
export interface Swallows {
  /** Nobody larger than this, where it is not said of whoever the action is for. */
  size?: CreatureSize;
  /** How many of them at a time. */
  most: number;
  /** What whoever is inside has meanwhile. */
  what: GivenCondition[];
  /** What it does to them. */
  hurts: DamagePart[];
  /** As each turn of whoever swallowed them begins or ends, or as each of their own begins. "once": as the next one ends, and then they are out of it. */
  when: "begins" | "ends" | "theirs" | "once";
  /** So much damage from inside in one turn, and it makes a Constitution saving throw as that turn ends, or has to let them out. */
  spits?: { damage: number; dc: number };
  /** Feet of movement it takes to get out of it once it is dead. */
  out: number;
  /** The attack it cannot make meanwhile. */
  bars?: string;
  /** "can't teleport" (the Tarrasque's). */
  stays?: true;
}

/** Whoever swallowed somebody, by what it left on them. `slain` on it says that one is down, and they can climb out. */
/**
 * What keeps them from teleporting: a Tarrasque that has swallowed them, or has them in its jaws. monsters-a-z/tarrasque:
 * "A swallowed creature has the Blinded and Restrained conditions and can't teleport" and "Until the grapple ends, the
 * target has the Restrained condition and can't teleport."
 */
export const tetheredIn = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.stays === true && g.personId === personId && (g.what === "swallowed" || g.what === "grappled"));
export const tetheredWhy = (who: string, by: string, g: Pick<Given, "what">): string => (g.what === "swallowed" ? `${who} is inside ${by}, and cannot teleport out of it.` : `${by} has hold of ${who}, who cannot teleport until they are free.`);
export const swallowedIn = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "swallowed" && g.personId === personId);
/** Everybody somebody has inside, alive. */
export const swallowedBy = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "swallowed" && g.by === personId && !g.eaten);

/** Why somebody cannot make an attack while they have somebody inside, or nothing: "it can't use Bite while it has a swallowed target". */
export function fullWhy(on: readonly Given[], personId: number, attack: string): string {
  const g = swallowedBy(on, personId).find((x) => x.bars === attack);
  return g ? `It has ${g.who} inside, and makes no ${attack} attack meanwhile.` : "";
}

/** What being swallowed leaves on somebody: that they are inside, and everything that rides on it. `base`: whom, by whom, with what. */
export function swallowGives(base: Pick<Given, "personId" | "who" | "by" | "source">, s: Swallows): Given[] {
  const part = (p: DamagePart) => ({ count: p.count, sides: p.sides, kind: p.kind as string, ...(p.plus ? { plus: p.plus } : {}) });
  const [first, second] = s.hurts.map(part);
  const turns = (p: typeof first): Partial<Given> => (!p ? {} : s.when === "begins" ? { saps: p } : s.when === "theirs" ? { starts: p } : { digests: { ...p, ...(s.when === "once" ? { once: true as const } : {}) } });
  const inside: Given = { what: "swallowed", ...base, until: "fight", climbs: s.out, ...turns(first), ...(s.spits ? { spits: s.spits } : {}), ...(s.bars ? { bars: s.bars } : {}), ...(s.stays ? { stays: true as const } : {}) };
  // Damage of a second kind comes of itself, with the first thing that rides on it.
  return [inside, ...s.what.map((what, i): Given => ({ what, ...base, until: "fight", upon: "swallowed", ...(i === 0 ? turns(second) : {}) }))];
}

/** What is said as it happens. */
export const swallowSays = (who: string, target: string, what: readonly string[]): string => `${who} swallows ${target} whole.${what.includes("blinded") ? ` It is dark in there, and ${target} can hardly move.` : what.includes("restrained") ? ` ${target} can hardly move in there.` : ""}`;
/** As they come out of it, by what had it let them go. */
export const outSays = (who: string, from: string, how: "spat" | "climbs" | "falls"): string => (how === "spat" ? `${from} spits ${who} out, and they land on the ground.` : how === "climbs" ? `${who} climbs out of ${from}, and lies on the ground.` : `${who} is pulled out of ${from}, and lies on the ground.`);

/** Why somebody inside does not walk. */
export const insideWalk = (who: string, from: string, feet: number | null): string => (feet === null ? `${who} is inside ${from}, and goes wherever ${from} does.` : `${who} is inside ${from} still. Climbing out of it takes ${feet} feet of their movement.`);

/** What its saving throw is called on its line. */
export const KEEPS_DOWN = "To keep down what it swallowed";
