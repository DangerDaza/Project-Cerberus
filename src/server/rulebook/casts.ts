import type { UseNow } from "../../shared/rulebook-classes.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { hitsOf } from "./hits.ts";
import { spellNamed } from "./library.ts";

/** The spells of theirs that something can still follow: those since the turn began in a fight, and outside one the last thing that happened. */
export function castsNow(world: WorldDb, storyId: number, personId: number, fighting: boolean, lines: readonly DiceRoll[]): NonNullable<UseNow["casts"]> {
  const last = lines.at(-1)?.cast;
  const casts = fighting ? hitsOf(world, storyId).casts(personId) : last?.personId === personId && last.how !== "again" ? [{ spell: last.spell, slot: last.how === "slot" || last.how === "pact", level: last.slot }] : [];
  return casts.map((c) => {
    const entry = spellNamed(c.spell);
    return { ...c, school: entry?.school ?? "", action: /^action/i.test(entry?.castingTime ?? "") };
  });
}
