// How somebody the app plays weighs what they could do with a turn (docs/rulebook.md R179).
//
// Everything they could do is put on one scale: how many Hit Points it is worth to their side. A blow is worth what it
// deals on average, and more when it brings somebody down who hurts them; healing is worth most when somebody could
// drop before their next turn. This file knows numbers only. What can be done at all is asked of the same code the
// player's buttons use (src/server/rulebook/think.ts), and no number of it is ever shown or told to the narrator.

/** One thing that may land: how likely, and what it deals on average when it does. */
export interface Blow {
  chance: number;
  deals: number;
}

/** What dice come to around their average: a low, a middling and a high throw. */
const SPREAD: readonly { share: number; of: number }[] = [
  { share: 0.3, of: 0.6 },
  { share: 0.4, of: 1 },
  { share: 0.3, of: 1.4 },
];

/** What some blows deal on average. */
export const dealt = (blows: readonly Blow[]): number => blows.reduce((sum, b) => sum + b.chance * b.deals, 0);

/** How likely some blows together bring somebody with so many Hit Points to 0. */
export function fellChance(hp: number, blows: readonly Blow[]): number {
  if (hp <= 0) return 1;
  /** How likely each amount is so far, short of what brings them down. */
  let sums = new Map<number, number>([[0, 1]]);
  let down = 0;
  for (const b of blows) {
    if (b.chance <= 0 || b.deals <= 0) continue;
    const next = new Map<number, number>();
    const add = (sum: number, share: number): void => {
      if (sum >= hp) down += share;
      else next.set(sum, (next.get(sum) ?? 0) + share);
    };
    for (const [sum, share] of sums) {
      if (b.chance < 1) add(sum, share * (1 - b.chance));
      for (const s of SPREAD) add(Math.round(sum + b.deals * s.of), share * b.chance * s.share);
    }
    sums = next;
  }
  return Math.min(1, down);
}

/** How likely a d20 with so much added reaches a number. A natural 1 misses and a natural 20 hits where it is an attack. */
export function d20Chance(bonus: number, needs: number, mode: "normal" | "advantage" | "disadvantage", attack = true): number {
  const lowest = needs - bonus;
  const faces = Math.max(attack ? 1 : 0, Math.min(attack ? 19 : 20, 21 - lowest));
  const one = faces / 20;
  return mode === "advantage" ? 1 - (1 - one) ** 2 : mode === "disadvantage" ? one * one : one;
}

/** Somebody as the scale sees them. */
export interface Weighed {
  hp: number;
  max: number;
  /** What they deal in a turn of theirs, on average. */
  output: number;
  /** What may land on them before their next turn. */
  incoming: readonly Blow[];
  /** The Death Saving Throws they have failed: with every one of them, getting to them can wait less. */
  failed?: number;
}

/** What one failed Death Saving Throw adds to what reaching somebody is worth. */
const EACH_FAILED = 6;
/** What stopping somebody from dying is worth, where it does not get them up again. */
export const steadyWorth = (w: Weighed): number => 2 + lossOf(w) * 0.75 + EACH_FAILED * (w.failed ?? 0);

/** The rounds a blow that brings an enemy down, or a spell that keeps one busy, is counted for. */
export const ROUNDS_AHEAD = 2;

/** What it costs a side when somebody of it goes down: their own turns, and the turns others spend on them. */
export const lossOf = (w: Pick<Weighed, "output">): number => 12 + ROUNDS_AHEAD * w.output;

/** What harm is worth: what it deals, no more than they have, and what is spared when it brings them down. */
export const harmWorth = (target: Pick<Weighed, "hp" | "output">, blows: readonly Blow[]): number =>
  Math.min(target.hp, dealt(blows)) + fellChance(target.hp, blows) * target.output * ROUNDS_AHEAD * 0.75;

/** How likely somebody goes down before their next turn, as they stand or with so many Hit Points more. */
export const dangerOf = (w: Weighed, more = 0): number => fellChance(Math.min(w.max, w.hp + more), w.incoming);

/** What healing somebody is worth. Somebody at 0 Hit Points gets up again with any of it. */
export function healWorth(w: Weighed, amount: number): number {
  const takes = Math.min(Math.max(0, w.max - w.hp), amount);
  if (takes <= 0) return 0;
  if (w.hp <= 0) return lossOf(w) * (1.2 - 0.4 * dangerOf(w, takes)) + takes * 0.25 + EACH_FAILED * (w.failed ?? 0);
  // A scratch is not worth a turn: healing counts for little while nothing could bring them down.
  return Math.max(0, dangerOf(w) - dangerOf(w, takes)) * lossOf(w) + takes * (w.hp * 2 <= w.max ? 0.25 : 0.08);
}

/**
 * What making every blow at somebody less likely is worth: the Dodge action's Disadvantage. It ends nothing and only
 * puts off what is coming, so it counts for less than it spares, and for nothing while they can take a blow or two.
 */
export function guardWorth(w: Weighed): number {
  if (w.hp * 2 > w.max || dangerOf(w) < 0.15) return 0;
  const less = w.incoming.map((b) => ({ ...b, chance: b.chance * b.chance }));
  return ((dealt(w.incoming) - dealt(less)) * 0.6 + (dangerOf(w) - fellChance(w.hp, less)) * lossOf(w)) * 0.45;
}

/**
 * What ending something is worth that takes so many Hit Points from them every round, a fire or a wound that bleeds:
 * what it would still take while the fight lasts, and how much likelier it brings them down. Fire on somebody who is
 * down already is a Death Saving Throw failed every round, so there it is worth what steadying them is.
 */
export function stopWorth(w: Weighed, deals: number, rounds: number): number {
  if (deals <= 0) return 0;
  if (w.hp <= 0) return steadyWorth(w);
  const sooner = fellChance(w.hp, [...w.incoming, { chance: 1, deals }]) - dangerOf(w);
  const later = deals * rounds >= w.hp ? 0.5 * lossOf(w) : 0;
  return Math.min(w.hp, deals * rounds) * 0.8 + Math.max(sooner * lossOf(w), later);
}

/** What a spell slot is worth keeping. The higher it is the more: a big one is not spent on what is nearly over. */
export function slotWorth(level: number, foesLeft: number): number {
  if (level <= 0) return 0;
  const plain = 1.2 * level + 0.3 * level * level;
  return foesLeft <= 10 * level ? plain * 1.6 : foesLeft >= 60 * level ? plain * 0.6 : plain;
}

/** What getting out of a grip or a spell's hold is worth, once it works. */
export function freeWorth(at: { restrained: boolean; /** What whoever holds them may deal them, and how likely that brings them down. */ grip: number; danger: number; loss: number; /** How much better their turn would be with their feet and hands free. */ better: number; /** What it takes from them every round for as long as they are in it, whatever anybody rolls. */ sure?: number }): number {
  return 2 + (at.restrained ? 4 : 0) + 0.4 * at.grip + 0.5 * at.danger * at.loss + ROUNDS_AHEAD * (Math.max(0, at.better) + 0.5 * (at.sure ?? 0));
}

/** What each thing a spell can leave on an enemy keeps them from, in turns of theirs. */
const KEEPS_FROM: Readonly<Record<string, number>> = {
  petrified: 3, unconscious: 2.4, paralyzed: 2.4, stunned: 2, incapacitated: 1.8, ruled: 2.4, "no-action": 1, blinded: 0.9, restrained: 0.9, frightened: 0.7, slowed: 0.7, either: 0.4, poisoned: 0.6, enfeebled: 0.5, charmed: 0.4, prone: 0.3, hushed: 0.6, baned: 0.4, hindered: 0.4, "no-reaction": 0.1, addled: 0.1,
};
/** Whom blows land on more easily: what the side of whoever did it gains, as a share of what it deals in a round. */
const LAYS_OPEN: Readonly<Record<string, number>> = { petrified: 0.4, unconscious: 0.6, paralyzed: 0.6, stunned: 0.4, blinded: 0.3, restrained: 0.3, lit: 0.45, marked: 0.1, prone: 0.15 };

/** What leaving these on an enemy is worth when it takes hold. The strongest of them counts, since most do the same thing twice. */
export const bindWorth = (whats: readonly string[], target: Pick<Weighed, "output">, sideDeals: number): number =>
  Math.max(0, ...whats.map((w) => KEEPS_FROM[w] ?? 0)) * target.output + Math.max(0, ...whats.map((w) => LAYS_OPEN[w] ?? 0)) * sideDeals * ROUNDS_AHEAD * 0.5;

/**
 * What searching for somebody hidden is worth, where nobody else is left to go for: once they are found, the blows of
 * whoever searched and of their side land as they should, and theirs come from nowhere no more. `own`: what the
 * searcher would deal now, striking at somebody they cannot see; `others`: what the rest of their side deals; `theirs`:
 * what whoever is hidden does.
 */
export const findWorth = (chance: number, own: number, others: number, theirs: number): number => chance * (ROUNDS_AHEAD * 0.5 * own + 0.4 * others + 0.25 * theirs);

/**
 * What a light is worth in the dark (docs/rulebook.md R245), for everyone on their side who cannot see those who see
 * them: what they do lands as it should, and what comes at them lands less. `share`: how many of those against them the
 * light would show.
 */
export const lightWorth = (blind: readonly { share: number; own: number; comes: number }[]): number => blind.reduce((sum, b) => sum + b.share * ROUNDS_AHEAD * (0.5 * b.own + 0.25 * b.comes), 0);

/** One thing somebody could do now. */
export interface Choice {
  /** What it is, so that one that turned out impossible is not tried again. */
  key: string;
  worth: number;
  /** What it takes of the turn: two that take the same are weighed against each other. */
  takes: "action" | "bonus" | "free";
  /** It makes what comes after it better (a Rage, a Shillelagh), so it is done first where nothing else needs what it takes. */
  first?: true;
  /** A spell slot goes on it. */
  slot?: true;
  /** Why they do it, for the player: one short sentence with no number in it. */
  says: string;
}

/** What is not worth doing at all. */
export const LEAST_WORTH = 0.4;

/** How near the best something has to come for the choice between them to be a close call. */
const CLOSE = 0.75;
/** The most that are weighed against each other then. */
const CLOSE_MOST = 4;

/** What is nearly as good as the best of them and takes the same of the turn, the best first. Of two said the same way one is enough. */
export function closeTo<T extends Choice>(all: readonly T[], best: T): T[] {
  const near = all.filter((c) => c !== best && !c.first && c.takes === best.takes && c.says !== "" && c.worth >= LEAST_WORTH && c.worth >= best.worth * CLOSE).sort((a, b) => b.worth - a.worth);
  return [best, ...near].filter((c, i, list) => list.findIndex((o) => o.says === c.says) === i).slice(0, CLOSE_MOST);
}

/** The one to do next, or nothing worth doing. */
export function choose<T extends Choice>(all: readonly T[]): T | undefined {
  const worth = all.filter((c) => c.worth >= LEAST_WORTH);
  const best = (list: readonly T[]): T | undefined => list.reduce<T | undefined>((b, c) => (b && b.worth >= c.worth ? b : c), undefined);
  const setup = best(worth.filter((c) => c.first && !worth.some((o) => !o.first && o.worth > c.worth && (o.takes === c.takes || (o.slot && c.slot)))));
  return setup ?? best(worth);
}
