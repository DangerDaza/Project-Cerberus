// How long a Barbarian's Rage lasts in a fight, and the ability Primal
// Knowledge takes.
//
// classes/barbarian/barbarian-class-features/level-1-rage, Duration: "The
// Rage lasts until the end of your next turn, and it ends early if you don
// Heavy armor or have the Incapacitated condition. If your Rage is still
// active on your next turn, you can extend the Rage for another round by
// doing one of the following: Make an attack roll against an enemy. Force an
// enemy to make a saving throw. Take a Bonus Action to extend your Rage."
//
// Nothing of it is kept anywhere else. It is read back from the lines of the
// fight, so Undo takes it back with them. Outside a fight there are no turns
// to count, and a Rage lasts until the scene ends, as before.

import type { FightEvent } from "./rulebook-fight.ts";
import type { Ability } from "./rulebook.ts";

/**
 * classes/barbarian/barbarian-class-features/level-15-persistent-rage: "your
 * Rage is so fierce that it now lasts for 10 minutes without you needing to
 * do anything to extend it from round to round. Your Rage ends early if you
 * have the Unconscious condition (not just the Incapacitated condition) or
 * don Heavy armor."
 */
export const PERSISTENT_FROM = 15;

/** What kept a Rage up this turn: an attack roll against an enemy, a saving throw forced on one, or the Bonus Action. */
export type RageKept = "" | "attack" | "save" | "bonus";

/** The use that spends a Bonus Action to keep a Rage up, and the one that ends it. */
export const RAGE_KEEP = "rage-keep";
export const RAGE_END = "rage-end";

export interface RageLine {
  fight?: FightEvent;
  use?: { personId: number; action: string; on?: string; saves?: readonly { targetId: number }[] };
  attack?: { personId: number; targetId: number };
  cast?: { personId: number; results: readonly { targetId: number; save?: unknown }[] };
}

export interface RageTurn {
  /** A fight is on, and the turn is theirs. */
  mine: boolean;
  /** The Rage was not entered on this turn: if it is on, this is the turn it lasts to the end of unless something keeps it up. */
  due: boolean;
  kept: RageKept;
}

/**
 * How the turn that is on stands for one person's Rage. `enemy` says whether
 * someone is an enemy of theirs: only a roll against one of those counts.
 */
export function rageTurn(lines: readonly (RageLine | null)[], personId: number, enemy: (personId: number) => boolean): RageTurn {
  let turn: number | undefined;
  let due = false;
  let kept: RageKept = "";
  for (const l of lines) {
    if (!l) continue;
    const f = l.fight;
    if (f?.type === "start" || f?.type === "end" || (f?.type === "leave" && f.over)) {
      turn = undefined;
      due = false;
      kept = "";
    }
    if (f && (f.type === "start" || f.type === "turn" || (f.type === "leave" && f.next !== ""))) {
      turn = f.turn;
      if (turn === personId) {
        // A Rage that is on as a turn of theirs begins was entered before it.
        due = true;
        kept = "";
      }
    }
    if (turn !== personId) continue;
    const u = l.use;
    if (u?.personId === personId) {
      // Entered on this turn: it "lasts until the end of your next turn".
      if (u.on === "rage") due = false;
      if (u.action === RAGE_KEEP) kept ||= "bonus";
      if ((u.saves ?? []).some((s) => enemy(s.targetId))) kept ||= "save";
    }
    if (l.attack?.personId === personId && enemy(l.attack.targetId)) kept ||= "attack";
    if (l.cast?.personId === personId && l.cast.results.some((r) => r.save !== undefined && enemy(r.targetId))) kept ||= "save";
  }
  return { mine: turn === personId, due, kept };
}

/** What becomes of a Rage as the turn of the one raging ends. */
export type RageEnd = "stays" | "bonus" | "ends";

/**
 * The end of a raging Barbarian's turn. A Rage entered this turn stays, and
 * so does one an attack or a forced saving throw kept up. Otherwise the Bonus
 * Action goes on it when it is still there: the book makes that a choice
 * ("you can extend"), and the app takes it, since a Bonus Action nobody used
 * is lost with the turn anyway. With the Bonus Action spent, the Rage ends.
 */
export function rageAtTurnEnd(now: RageTurn, level: number, bonusLeft: boolean): RageEnd {
  if (!now.mine || !now.due || now.kept !== "" || level >= PERSISTENT_FROM) return "stays";
  return bonusLeft ? "bonus" : "ends";
}

export const RAGE_WORDS = {
  bonus: "Nothing they did this turn kept the Rage up (an attack roll against an enemy, or a saving throw forced on one), so their Bonus Action went on it. It lasts to the end of their next turn.",
  ends: "It ends with a turn in which they neither attacked an enemy nor made one roll a saving throw, and their Bonus Action was spent on something else.",
  out: (why: string): string => `${why}: a Rage ends when they can take no action.`,
} as const;

// ---- Primal Knowledge ----------------------------------------------------------------------

/**
 * classes/barbarian/barbarian-class-features/level-3-primal-knowledge: "while
 * your Rage is active ... whenever you make an ability check using one of the
 * following skills, you can make it as a Strength check even if it normally
 * uses a different ability: Acrobatics, Intimidation, Perception, Stealth, or
 * Survival."
 */
export const PRIMAL_SKILLS: readonly string[] = ["acrobatics", "intimidation", "perception", "stealth", "survival"];

/** Whether Primal Knowledge lets a check be made with Strength in place of the ability asked for. */
export const primalFits = (raging: boolean, has: boolean, kind: string, skill: string, ability: Ability): boolean => raging && has && kind === "check" && ability !== "str" && PRIMAL_SKILLS.includes(skill);

export const primalWhy = (asked: string): string => `Primal Knowledge: made with Strength in place of ${asked}, which gives the better chance while their Rage is on.`;
