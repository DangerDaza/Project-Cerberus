// Telling the narrator what you do in the middle of a fight: anything no button is there for (docs/rulebook.md R52).
// What was told and what came of it are lines of the story like every other blow. Where people stand, and what the next
// attack gains or loses by it, is read back from those lines, so Undo takes it back with them.

import type { AttackRoll, Cover } from "./rulebook-attack.ts";
import type { GiftDone } from "./rulebook-born.ts";
import type { FightEvent } from "./rulebook-fight.ts";

/** The most letters one telling may have. Longer than a call to the team, still a move and not a chapter. */
export const TELL_MOST = 400;

/** Where someone is from now on, in a few words: "behind the cart". */
export interface Place {
  personId: number;
  who: string;
  place: string;
  cover: Exclude<Cover, "total">;
}

/** What the next attack roll someone makes is made with. */
export interface NextAttack {
  personId: number;
  who: string;
  way: "advantage" | "disadvantage";
}

/** One line of it: what the player told, or what came of the roll it needed. */
export interface FightTell {
  /** The player's character, and what they told. Both empty on a line that says what came of a roll. */
  who: string;
  you: string;
  /** What the narrator answers. */
  says: string;
  places?: Place[];
  next?: NextAttack[];
  /** Who does nothing but guard themselves: attacks against them have Disadvantage until their next turn. */
  guard?: { personId: number; who: string }[];
  /** What the app could not do of it, each a sentence for the player. */
  missed?: string[];
}

/** The same as one line of the story. */
export const tellLine = (t: FightTell): string =>
  [
    t.you ? `${t.who}: ${t.you}` : "",
    t.says,
    ...(t.next ?? []).map((n) => `${n.who}'s next attack roll has ${n.way === "advantage" ? "Advantage" : "Disadvantage"}.`),
    ...(t.guard ?? []).map((g) => `${g.who} guards themselves until their next turn.`),
    ...(t.missed ?? []).map((m) => `That did not happen: ${m}`),
  ]
    .filter((x) => x !== "")
    .join(" ");

/** What has been told in a fight and still counts. */
export interface Stance {
  places: Map<number, Place>;
  next: Map<number, NextAttack["way"]>;
  guard: Set<number>;
  /** Vex: whose next attack against whom has Advantage. `turn`: their own next turn has begun, and at its end it is gone. */
  vex: Map<number, { targetId: number; turn: boolean }>;
  /** Sap: whose next attack roll has Disadvantage, and Slow: whose Speed is 10 feet less, each until the turn of who did it. */
  sapped: Map<number, number>;
  slowed: Map<number, number>;
  /** The same for a Frost Goliath's Frost's Chill, which is no mastery and counts beside one. */
  chilled: Map<number, number>;
  /** Topple: who is on the ground, until they get up as their own turn begins. */
  prone: Set<number>;
  /** Hide: who is out of sight until they attack or cast, and Steady Aim: whose next attack this turn has Advantage. */
  hidden: Set<number>;
  aim: Set<number>;
}

const none = (): Stance => ({ places: new Map(), next: new Map(), guard: new Set(), vex: new Map(), sapped: new Map(), slowed: new Map(), chilled: new Map(), prone: new Set(), hidden: new Set(), aim: new Set() });

/** What one line of a fight says that this is read from. */
export interface StanceLine {
  fight?: FightEvent;
  attack?: Pick<AttackRoll, "personId"> & Partial<Pick<AttackRoll, "targetId" | "mastery">>;
  cast?: { personId: number; results: readonly { targetId: number; attack?: unknown }[] };
  tell?: FightTell;
  gift?: Pick<GiftDone, "personId" | "targetId" | "id">;
  use?: { personId: number; action: string; what?: string; saves?: readonly { success: boolean }[] };
}

/** How many feet slower someone is for now. */
export const slowedBy = (s: Stance, personId: number): number => (s.slowed.has(personId) ? 10 : 0) + (s.chilled.has(personId) ? 10 : 0);

/** What of it an attack roll against someone gains or loses, each with why. */
export function leanOf(s: Stance, by: number, target: number, targetName: string): { better: string[]; worse: string[] } {
  const next = s.next.get(by);
  return {
    better: [
      ...(s.hidden.has(by) ? ["Hidden: Advantage."] : []),
      ...(s.aim.has(by) ? ["Steady Aim: Advantage."] : []),
      ...(next === "advantage" ? ["What was done before it: Advantage."] : []), ...(s.vex.get(by)?.targetId === target ? ["Vex: Advantage on the next attack against them."] : [])],
    worse: [
      ...(next === "disadvantage" ? ["What was done before it: Disadvantage."] : []),
      ...(s.sapped.has(by) ? ["Sap: Disadvantage on their next attack."] : []),
      ...(s.guard.has(target) ? [`${targetName} guards themselves: Disadvantage.`] : []),
      ...(s.hidden.has(target) ? [`${targetName} is hidden: Disadvantage.`] : []),
    ],
  };
}

export function stanceOf(lines: readonly (StanceLine | null)[]): Stance {
  let s = none();
  const until = (map: Map<number, number>, turn: number): void => {
    for (const [who, by] of map) if (by === turn) map.delete(who);
  };
  for (const roll of lines) {
    if (!roll) continue;
    if (roll.fight?.type === "start" || roll.fight?.type === "end") s = none();
    if (roll.fight?.type === "turn" || (roll.fight?.type === "leave" && roll.fight.next !== "")) {
      const turn = roll.fight.turn;
      s.guard.delete(turn);
      s.aim.clear();
      s.prone.delete(turn);
      until(s.sapped, turn);
      until(s.slowed, turn);
      until(s.chilled, turn);
      for (const [who, v] of s.vex) {
        if (who === turn) v.turn = true;
        else if (v.turn) s.vex.delete(who);
      }
    }
    // An attack roll uses up what was waiting for it, a spell's as well.
    const struck = roll.attack ? [roll.attack.targetId] : (roll.cast?.results ?? []).filter((r) => r.attack).map((r) => r.targetId);
    const by = roll.attack?.personId ?? roll.cast?.personId;
    // rules-glossary/rules-definitions/hide-action: hidden until "you make an attack roll, or you cast a spell".
    if (by !== undefined) s.hidden.delete(by);
    if (by !== undefined && struck.length > 0) {
      s.aim.delete(by);
      s.next.delete(by);
      s.sapped.delete(by);
      if (struck.includes(s.vex.get(by)?.targetId)) s.vex.delete(by);
    }
    const target = roll.attack?.targetId;
    if (by !== undefined && target !== undefined) {
      const did = roll.attack?.mastery;
      if (did?.name === "Vex") s.vex.set(by, { targetId: target, turn: false });
      if (did?.name === "Sap") s.sapped.set(target, by);
      if (did?.name === "Slow") s.slowed.set(target, by);
      if (did?.name === "Topple" && did.save && !did.save.success) s.prone.add(target);
      // Pushed away, they are no longer behind what they stood behind.
      if (did?.name === "Push") {
        s.places.delete(target);
        s.hidden.delete(target);
      }
    }
    if (roll.gift?.id === "frost") s.chilled.set(roll.gift.targetId, roll.gift.personId);
    if (roll.gift?.id === "hill") s.prone.add(roll.gift.targetId);
    // Somewhere else in a blink: no longer beside, or behind, what they were.
    if (roll.use?.action === "clouds-jaunt") s.places.delete(roll.use.personId);
    if (roll.use?.action === "patient-defense") s.guard.add(roll.use.personId);
    if (roll.use?.action === "steady-aim") s.aim.add(roll.use.personId);
    if (roll.use?.what === "Hide" && roll.use.saves?.[0]?.success) s.hidden.add(roll.use.personId);
    for (const p of roll.tell?.places ?? []) {
      // Out from behind what hid them, they are seen.
      if (p.cover !== "three-quarters") s.hidden.delete(p.personId);
      if (p.place) s.places.set(p.personId, p);
      else s.places.delete(p.personId);
    }
    for (const n of roll.tell?.next ?? []) s.next.set(n.personId, n.way);
    for (const g of roll.tell?.guard ?? []) s.guard.add(g.personId);
  }
  return s;
}
