// What a dragon, a lich and the like have that nobody else does: a saving throw they failed and succeed on instead, so
// many times a day (docs/rulebook.md R251), and so many Legendary Actions right after the turns of others (R252).

import { legendsOf } from "../../shared/rulebook-acts.ts";
import { ATTACK_EFFECTS, attacksOf } from "../../shared/rulebook-attack.ts";
import type { Fighter, FightState } from "../../shared/rulebook-fight.ts";
import { canAct } from "../../shared/rulebook-full.ts";
import { fightIn, legendSays, legendsTaken, waysOfLegend, type LegendDone } from "../../shared/rulebook-legends.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { actsSpent, spentWhy } from "./acts.ts";
import { defiedSoFar } from "./dice.ts";
import { standingNow } from "./full.ts";
import { countedConditions, getSetting } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { isSunk } from "./water.ts";

/** One way of taking a Legendary Action: which, and what it lets them do. */
export type LegendWay = ReturnType<typeof waysOfLegend>[number];

/** The ways somebody could take one now, right after somebody else's turn: none once their uses are spent, or one was taken already. */
export function legendWays(world: WorldDb, storyId: number, fight: FightState, personId: number): LegendWay[] {
  const sheet = sheetIn(world, storyId, personId);
  const legends = legendsOf(sheet);
  if (!legends) return [];
  const had = legendsTaken(linesNow(world, storyId), personId);
  const times = (fight.lair && legends.uses.lair) || legends.uses.times;
  if (had.now || had.names.length >= times) return [];
  // monsters/parts-of-a-stat-block/legendary-actions: "The monster can't take a Legendary Action if it has the
  // Incapacitated condition or is otherwise unable to take actions."
  if (!canAct(standingNow(world, storyId, personId)) || countedConditions(world, storyId, personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction)) return [];
  const on = lastingNow(world, storyId);
  const has = on.some((g) => g.by === personId && (g.what === "charmed" || g.what === "grappled"));
  return legends.all
    .filter((l) => !(l.once && had.names.includes(l.name)) && (!l.uses?.holds || has) && (!l.wet || isSunk(world, storyId, personId)))
    .flatMap(waysOfLegend)
    // A sheet keeps "Grave Strike (Vampire Form Only)" under all of its name.
    .flatMap((way) => (way.blow === undefined ? [way] : attacksOf(sheet).filter((a) => a.name === way.blow || a.name.startsWith(`${way.blow} (`)).map((a) => ({ ...way, blow: a.name }))));
}

/** The line of one. It is the last word on whose turn it is until the turn is handed on. */
export const legendLine = (way: LegendWay, who: Pick<Fighter, "personId" | "name">, after: number, note: string, guards: LegendDone["guards"] = []): DiceRoll => ({
  label: "", sides: 0, rolled: 0, bonus: 0, total: 0,
  legend: { personId: who.personId, who: who.name, ...way, after, ...(note !== "" ? { note } : {}), ...(guards.length > 0 ? { guards } : {}) },
  tell: { who: "", you: "", says: legendSays(who.name, way.name) },
});

/** What a success on a saving throw keeps from somebody: so many Hit Points, something else that matters, or nothing at all, since they let it happen. */
export type Spares = number | "much" | "none";

/** The name of what lets somebody succeed on a saving throw they failed, while they have one left today, those of the line being made counted. */
export function defianceNow(world: WorldDb, storyId: number, personId: number): string | undefined {
  const trait = traitOf(sheetIn(world, storyId, personId), "defies");
  if (!trait) return undefined;
  const spent = actsSpent(world, storyId, personId);
  const day = new Map(spent.day).set(trait.name, (spent.day.get(trait.name) ?? 0) + defiedSoFar(personId));
  return spentWhy(trait, { ...spent, day }) ? undefined : trait.name;
}

/** Of what a failed saving throw leaves, what an enemy gets up from again by itself, and saves nothing for. */
const SLIGHT: readonly string[] = ["prone"];
/** And of the Hit Points they have left, the part that makes damage worth it. */
const DEAR = 1 / 4;

/**
 * An enemy of the player's in a fight failed a saving throw, and succeeds instead where it is worth one: against what
 * leaves a condition on them or does something else that lasts, and against damage once it is a good part of what they
 * have left. In a world where enemies fight plainly they let it stand, as they do every roll of theirs (R237). Answers
 * the name of what they did it with. Anybody else is asked by a button (menders.ts).
 */
export function defies(world: WorldDb, storyId: number, personId: number, against: readonly string[], spares: Spares | undefined): string | undefined {
  if (spares === "none" || getSetting(world).mode !== "full" || getSetting(world).foesPlain) return undefined;
  const fight = fightIn(linesNow(world, storyId));
  if (fight?.fighters.find((f) => f.personId === personId)?.side !== "against") return undefined;
  const { hp, state } = standingNow(world, storyId, personId);
  const worth = against.some((c) => !SLIGHT.includes(c)) || spares === "much" || (typeof spares === "number" && spares > 0 && spares >= hp * DEAR);
  return state === "up" && worth ? defianceNow(world, storyId, personId) : undefined;
}
