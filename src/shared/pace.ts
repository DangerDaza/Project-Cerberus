// How often a head acts, as one word. Seven numbers decide it (rules.ts,
// HeadsTuning), and seven numbers are too many to reason about: so each head
// has three paces to pick from, and the numbers stay behind "Fine-tune" in
// Settings for whoever wants them. Pure.

import { DEFAULT_TUNING, type HeadName, type HeadsTuning } from "./rules.ts";

export const PACES = ["rarely", "sometimes", "often"] as const;
export type Pace = (typeof PACES)[number];

export const PACE_NAMES: Record<Pace, string> = { rarely: "Rarely", sometimes: "Sometimes", often: "Often" };

type EvilNumbers = Pick<HeadsTuning, "evilFrom" | "evilWait" | "evilRest" | "evilDice">;
type ChaosNumbers = Pick<HeadsTuning, "chaosFrom" | "chaosWait" | "chaosRest">;

/**
 * The numbers each pace stands for. "Sometimes" is how Cerberus starts out.
 * Evil counts while things go well, so a lower bar, a shorter wait, a shorter
 * rest and more dice all make it act more often. Chaos counts while a story
 * is calm, so a higher bar does.
 */
export const PACE_NUMBERS: { evil: Record<Pace, EvilNumbers>; chaos: Record<Pace, ChaosNumbers> } = {
  evil: {
    rarely: { evilFrom: 9, evilWait: 8, evilRest: 24, evilDice: 1 },
    sometimes: { evilFrom: DEFAULT_TUNING.evilFrom, evilWait: DEFAULT_TUNING.evilWait, evilRest: DEFAULT_TUNING.evilRest, evilDice: DEFAULT_TUNING.evilDice },
    often: { evilFrom: 7, evilWait: 2, evilRest: 6, evilDice: 5 },
  },
  chaos: {
    rarely: { chaosFrom: 2, chaosWait: 6, chaosRest: 12 },
    sometimes: { chaosFrom: DEFAULT_TUNING.chaosFrom, chaosWait: DEFAULT_TUNING.chaosWait, chaosRest: DEFAULT_TUNING.chaosRest },
    often: { chaosFrom: 4, chaosWait: 1, chaosRest: 3 },
  },
};

/** The pace a head's numbers stand for, or null when they are somebody's own. */
export function paceOf(head: HeadName, tuning: HeadsTuning): Pace | null {
  const kept = tuning as unknown as Record<string, number>;
  return PACES.find((pace) => Object.entries(PACE_NUMBERS[head][pace]).every(([key, value]) => kept[key] === value)) ?? null;
}
