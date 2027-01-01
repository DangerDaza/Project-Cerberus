// A Barbarian's Rage as a fight's turns end (src/shared/rulebook-rage.ts).
//
// Before a turn passes, the app looks at whoever is raging. A Rage that
// nothing kept up this turn takes the Bonus Action, or ends; and a Rage ends
// for anyone a condition card keeps from acting. Each is a line of its own in
// the story, a class feature used like any other, so the narrator is told and
// Undo takes it back. A Rage that ends because its Barbarian was brought to 0
// Hit Points needs no line: that is read back from the blow (used.ts).

import type { UseRoll } from "../../shared/rulebook-classes.ts";
import type { FightState } from "../../shared/rulebook-fight.ts";
import { INCAPACITATING, bookCondition } from "../../shared/rulebook-play.ts";
import { PERSISTENT_FROM, RAGE_END, RAGE_KEEP, RAGE_WORDS, rageAtTurnEnd, rageTurn, type RageTurn } from "../../shared/rulebook-rage.ts";
import type { Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { countedConditions } from "./light.ts";
import { linesNow, turnLeftNow } from "./stance.ts";
import { useEvents, usesNow } from "./used.ts";
import { levelIn } from "../../shared/rulebook-classes.ts";

/** Anyone not on their own side is an enemy: somebody outside the fight who is attacked all the same counts as one. */
const enemyOf = (state: FightState, personId: number): ((other: number) => boolean) => {
  const side = state.fighters.find((f) => f.personId === personId)?.side;
  return (other) => other !== personId && state.fighters.find((f) => f.personId === other)?.side !== side;
};

/** How this turn stands for someone's Rage, for the screen: nothing when they are not raging on their own turn of a fight. */
export function rageNow(world: WorldDb, storyId: number, state: FightState | null, personId: number, level: number, lines: DiceRoll[] = linesNow(world, storyId)): (RageTurn & { bonus: boolean }) | null {
  if (!state || state.turn !== personId || level >= PERSISTENT_FROM) return null;
  const turn = rageTurn(lines, personId, enemyOf(state, personId));
  return { ...turn, bonus: turnLeftNow(world, storyId, personId)?.left.bonus ?? false };
}

/** What the end of the turn that is on does to anyone's Rage. Called before the turn passes. */
export function ragesAtTurnEnd(world: WorldDb, storyId: number, sceneId: number, state: FightState): void {
  const events = useEvents(world, storyId);
  const lines = linesNow(world, storyId);
  for (const f of state.fighters) {
    const uses = usesNow(world, storyId, f.personId, events);
    if (!uses?.state.on.includes("rage")) continue;
    const level = levelIn(uses.cls, "barbarian");
    const write = (action: string, text: string, note: string, more: { off?: string; spends?: Spends }): void => {
      const use: UseRoll = { personId: f.personId, who: f.name, action, name: "Rage", spent: [], ...(more.off ? { off: more.off } : {}), notes: [note] };
      const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...(more.spends ? { spends: more.spends } : {}) };
      world.addMessage({ storyId, sceneId, turnId: null, role: "event", kind: "dice", text: `Class feature. ${text}`, data: roll });
    };
    // classes/barbarian/barbarian-class-features/level-1-rage: "it ends early if you ... have the Incapacitated condition".
    // From level 15 only the Unconscious condition ends it, "not just the Incapacitated condition".
    const ends = (key: string): boolean => (level >= PERSISTENT_FROM ? key === "unconscious" : INCAPACITATING.has(key));
    const stuck = countedConditions(world, storyId, f.personId).find((c) => ends(bookCondition(c.name)?.key ?? ""));
    if (stuck) {
      write(RAGE_END, `${f.name}'s Rage ends.`, RAGE_WORDS.out(stuck.name.trim()), { off: "rage" });
      continue;
    }
    const now = rageNow(world, storyId, state, f.personId, level, lines);
    const end = now ? rageAtTurnEnd(now, level, now.bonus) : "stays";
    if (end === "bonus") write(RAGE_KEEP, `${f.name} keeps their Rage burning.`, RAGE_WORDS.bonus, { spends: { personId: f.personId, costs: ["bonus"] } });
    if (end === "ends") write(RAGE_END, `${f.name}'s Rage ends.`, RAGE_WORDS.ends, { off: "rage" });
  }
}
