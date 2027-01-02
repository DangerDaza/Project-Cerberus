// A Reaction that answers a hit (docs/rulebook.md R70).
//
// By the book such a Reaction is chosen the moment the attack roll lands, not
// afterwards with every later roll in view:
//
//   Shield: "Reaction, which you take when you are hit by an attack roll".
//   "Until the start of your next turn, you have a +5 bonus to AC, including
//   against the triggering attack".
//   Uncanny Dodge: "When an attacker that you can see hits you with an attack
//   roll, you can take a Reaction to halve the attack's damage against you
//   (round down)."
//   Deflect Attacks: "When an attack roll hits you and its damage includes
//   Bludgeoning, Piercing, or Slashing damage, you can take a Reaction to
//   reduce the attack's total damage against you. The reduction equals 1d10
//   plus your Dexterity modifier and Monk level."
//   Cutting Words: "When a creature that you can see within 60 feet of
//   yourself makes a damage roll or succeeds on an ability check or attack
//   roll, you can take a Reaction to expend one use of your Bardic
//   Inspiration; roll your Bardic Inspiration die, and subtract the number
//   rolled from the creature's roll".
//   Stone's Endurance: "When you take damage, you can take a Reaction to roll
//   1d12. Add your Constitution modifier to the number rolled and reduce the
//   damage by that total."
//   Storm's Thunder: "When you take damage from a creature within 60 feet of
//   you, you can take a Reaction to deal 1d8 Thunder damage to that creature."
//
// So in a fight the app stops at the hit: the attack's line is the newest in
// the story, the one who was hit (or a Bard beside them) is offered what they
// have, and with an answer chosen the app takes that line back, writes the
// Reaction's own line, and makes the same attack again with the same dice and
// the answer in it. With none chosen the fight goes on.
//
// Which Reactions there are, and what sets each off, is one table:
// src/shared/rulebook-reactions.ts (R148).
//
// Pure: no database, no AI. The server half is src/server/rulebook/answer.ts.

import type { DamageRolled } from "./rulebook-attack.ts";
import type { RollMode } from "./rulebook-play.ts";

export const ANSWER_IDS = ["shield", "uncanny-dodge", "deflect-attacks", "cutting-words", "stones-endurance", "storms-thunder", "chain-resistance", "superior-hunters-defense", "hellish-rebuke", "counterspell", "parry", "riposte", "redirect-attack", "reflexive-antennae", "deflect-missile", "split", "whirlwind-of-sand", "protection", "ink-cloud"] as const;
/** One of the book's, or one of a subclass of the world's own, by "own-" and its id: that one turns the blow as it stands, and the attack is not made again. */
export type AnswerId = (typeof ANSWER_IDS)[number] | `own-${string}`;

/** What an answer does to the attack as it is made again. Shield does it through the Armor Class its casting leaves. */
export interface HitAnswer {
  /** The answer's name, kept on the attack's line: an answered attack is not answered twice. */
  name: string;
  /** The attack's damage is halved, rounded down. */
  halve?: true;
  /** This much comes off the attack's damage. */
  less?: number;
  /** This much comes off the attack roll. */
  off?: number;
  /** This much is added to the Armor Class of whoever was hit, against this attack alone: a stat block's Parry. */
  guard?: number;
  /** The attack's d20 counts as this now: it was thrown again before the attack is made again. */
  die?: number;
  /** Whoever was hit has Resistance to the attack's damage: a Warlock's Investment of the Chain Master, for their familiar. */
  resist?: true;
  /** It was aimed at this one, and somebody else is the target of it now: a Goblin Boss's Redirect Attack. The roll stands as it was made. */
  meant?: { who: string; mode: RollMode };
}

/** The attack roll was made before it had another target, and is not thrown in another way for that. */
export const meantWhy = (answer: Pick<HitAnswer, "name" | "meant">): string => `${answer.name}: it was aimed at ${answer.meant!.who}, and the roll stands as it was made.`;

/** One answer somebody can give, as the fight's screen offers it. */
export interface AnswerChoice {
  id: AnswerId;
  personId: number;
  who: string;
  /** "Shield", "Uncanny Dodge". */
  name: string;
  /** What it would come to, as far as that is known before it is chosen. */
  would: string;
  /** How many of what it costs are spent, where they may say so. For a spell, the level of the slot, or 0 for none. */
  amount?: number;
  /** What a spell would be paid with, where there is more than one way: "a level 2 slot". */
  paid?: string;
  /** Whom it is done with or to, where there are more people than one for it. */
  at?: number;
}

/** What the player answers with: which answer, and whose Reaction it is. */
export interface AnswerRequest {
  answer: AnswerId;
  personId: number;
  amount?: number;
  at?: number;
}

/** What can still be answered, a hit or an enemy's spell: the newest line of the story. */
export interface AnswerOffer {
  messageId: number;
  /** It is a spell, and this is its name. */
  spell?: string;
  attackerId: number;
  attacker: string;
  targetId: number;
  target: string;
  /** "Bandit hits Sam Calloway with Scimitar: 17 against Armor Class 15, for 6 damage." */
  words: string;
  answers: AnswerChoice[];
}

/** The dice a piece of work drew, in order: how many sides each had and how it fell. */
export type Drawn = [sides: number, fell: number][];

/** What an attack's line keeps so that the same attack can be made again: what was asked, and the dice it drew. */
export interface Again {
  asked: Record<string, unknown>;
  drawn: Drawn;
  /** What has answered it already: made again once more, all of that is in it still. */
  answers?: HitAnswer[];
  /** What of a use of their own turned it already, as "own-id/person": none of those is offered for it twice. */
  used?: string[];
}

/** What may be asked of an attack, kept with its line. Nothing else of a request is. */
const ASKED = ["personId", "targetId", "attack", "how", "extras", "cover", "close", "longRange", "crowded", "advantage", "disadvantage", "fearOutOfSight", "onGrappler", "knockOut", "mastery", "back"] as const;

/** A request for an attack with only what an attack reads of it. */
export function askedOf(raw: unknown): Record<string, unknown> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of ASKED) {
    const v = r[key];
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[key] = v;
    else if (Array.isArray(v)) out[key] = v.filter((x): x is string => typeof x === "string").slice(0, 24);
  }
  return out;
}

const sum = (parts: readonly DamageRolled[]): number => parts.reduce((n, p) => n + p.total, 0);

/**
 * The attack's damage with an answer taken off it, part by part, before it
 * meets the target's Resistance: "Modifiers to damage are applied in the
 * following order: adjustments such as bonuses, penalties, or multipliers are
 * applied first; Resistance is applied second; and Vulnerability is applied
 * third." What comes off is taken from the first part first.
 */
export function lessened(parts: readonly DamageRolled[], answer: Pick<HitAnswer, "halve" | "less">): { parts: DamageRolled[]; before: number; after: number } {
  const before = sum(parts);
  const after = answer.halve ? Math.floor(before / 2) : Math.max(0, before - Math.max(0, answer.less ?? 0));
  let off = before - after;
  const out = parts.map((p) => {
    const take = Math.min(p.total, off);
    off -= take;
    return take > 0 ? { ...p, total: p.total - take } : p;
  });
  return { parts: out, before, after };
}

/** What Shield would do to an attack roll that hit, before it is cast, or anything else that adds to the Armor Class. */
export function shieldWould(hit: { total: number; ac: number; rolled20: boolean }, by = 5): { misses: boolean; words: string } {
  if (hit.rolled20) return { misses: false, words: "A 20 on the die hits whatever the Armor Class: it would still hit." };
  const misses = hit.total < hit.ac + by;
  return { misses, words: misses ? `It would miss: ${hit.total} against Armor Class ${hit.ac + by}.` : `It would still hit: ${hit.total} against Armor Class ${hit.ac + by}.` };
}

const BLUNT = ["Bludgeoning", "Piercing", "Slashing"];

/** Whether a Monk can deflect it: before level 13 the damage has to have Bludgeoning, Piercing or Slashing in it. */
export const deflects = (kinds: readonly string[], monkLevel: number): boolean => monkLevel >= 13 || kinds.some((k) => BLUNT.includes(k));

/** The attack's damage with everything that answered it taken off, one after the other, and why each took what it did. */
export function lessenedBy(parts: readonly DamageRolled[], answers: readonly HitAnswer[]): { parts: DamageRolled[]; why: string[] } {
  let out = [...parts];
  const why: string[] = [];
  for (const a of answers) {
    if (!a.halve && !a.less) continue;
    const less = lessened(out, a);
    out = less.parts;
    why.push(lessWhy(a, less.before, less.after));
  }
  return { parts: out, why };
}

/**
 * The dice of an attack with another number on its d20, or null when they are
 * not dice this can be done to: the attack roll is what an attack throws first.
 */
export function withDie(drawn: Drawn, threw: readonly number[], die: number): Drawn | null {
  if (!threw.every((n, i) => drawn[i]?.[0] === 20 && drawn[i]![1] === n)) return null;
  return drawn.map(([sides, fell], i) => [sides, i < threw.length ? die : fell]);
}

/** Why the attack's line says its damage came to less. */
export function lessWhy(answer: HitAnswer, before: number, after: number): string {
  if (answer.halve) return `${answer.name}: the attack's ${before} damage is halved, to ${after}.`;
  return `${answer.name}: ${before - after} comes off the attack's ${before} damage${after === 0 ? ", all of it" : `, which leaves ${after}`}.`;
}
