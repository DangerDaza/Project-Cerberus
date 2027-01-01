// How long a spell is held, and when its time is over in a fight (docs/rulebook.md R204).
//
// rules-glossary/rules-definitions/concentration: "the effect's description specifies how long the creator can
// concentrate on it: up to 1 minute, 1 hour, or some other duration." And spells/casting-spells/duration: "the spell
// ends after 1 minute has passed." "A round represents about 6 seconds in the game world", so a minute is ten of them.
//
// Nothing here is stored. The rounds are counted from the story's own lines, and the line that hands over the turn in
// which the time is up says so and ends the spell (src/server/rulebook/fight.ts).

import { turnTakers } from "./rulebook-fight.ts";
import { MINUTE_ROUNDS } from "./rulebook-lasting.ts";
import { extendedDuration } from "./rulebook-metamagic.ts";
import { lastsWith } from "./rulebook-spells.ts";

const MINUTES: Record<string, number> = { minute: 1, hour: 60, day: 1440 };

/** The length of a spell cast with a slot of this level: in the book's words, and in rounds. Null for one with no length. */
export function heldFor(entry: Parameters<typeof lastsWith>[0], slot: number, extended = false): { words: string; rounds: number } | null {
  const plain = lastsWith(entry, slot);
  const m = /(\d+) (round|minute|hour|day)s?\b/i.exec(extended ? (extendedDuration(plain) ?? plain) : plain);
  if (!m) return null;
  const unit = m[2]!.toLowerCase();
  return { words: m[0], rounds: unit === "round" ? Number(m[1]) : Number(m[1]) * MINUTES[unit]! * MINUTE_ROUNDS };
}

type Turns = Parameters<ReturnType<typeof turnTakers>>[0];
interface TimedLine {
  fight?: NonNullable<Turns> & { round?: number };
  cast?: { personId: number; concentration: boolean; how: string };
}

/**
 * How many rounds each caster has held their spell for as the last of these lines, which hands over a turn, is
 * reached, with whoever acts in that turn. Only the rounds of a fight are counted: what was cast before one begins
 * its time with it, and the time between two fights is nobody's to say.
 */
export function roundsHeld(lines: readonly TimedLine[]): { by: Map<number, number>; turn: number[] } {
  const takers = turnTakers();
  const since = new Map<number, number>();
  // The rounds of the fights before the one that is on, and its own.
  let before = 0;
  let round = 0;
  let on = false;
  let turn: number[] = [];
  for (const l of lines) {
    const f = l.fight;
    turn = takers(f);
    if (f?.type === "start") {
      before += round;
      round = 1;
      on = true;
    } else if (f?.type === "end" || f?.over) on = false;
    else if (f && on) round = f.round ?? round;
    if (l.cast?.concentration && l.cast.how !== "again") since.set(l.cast.personId, before + round + (on ? 0 : 1));
  }
  return { by: new Map([...since].map(([id, at]) => [id, before + round - at])), turn };
}

/** Whether a spell held for so many rounds has run its time: as its caster's turn comes round, or a round later when theirs will not come. */
export const timeIsUp = (held: number, rounds: number, theirTurn: boolean): boolean => held > rounds || (held === rounds && theirTurn);

/** The line that says so, for the story and the narrator. */
export const timeUpLine = (who: string, spell: string, words: string): string => `${who} has held ${spell} for ${words}, which is as long as it lasts. It ends.`;
