// What clings to somebody, in a fight of a world played the Full way (src/shared/rulebook-clings.ts, docs/rulebook.md
// R222): what it does as its own turn begins, how it lets go, and what having no breath does as a turn ends.
//
// Each is a line of its own, and the app's doing: `began` says so, and "Take it back" passes over it.

import { startsWhy } from "../../shared/rulebook-breakfree.ts";
import { DETACH_FEET, EXHAUSTION_DIES, agedLevels, chokedLevels, chokesSays, limbsMissing, tieOf } from "../../shared/rulebook-clings.ts";
import { ledBy, type FightState } from "../../shared/rulebook-fight.ts";
import { feebleDie, feebleDamageWhy, lastingFeeble, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, type Spends } from "../../shared/rulebook-turn.ts";
import { wardSays } from "../../shared/rulebook-wards.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { apart, dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { changeHitPoints, standingIn } from "./full.ts";
import { countedConditions } from "./light.ts";
import { charge, lastingNow, linesNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

const nameOf = (world: WorldDb, id: number): string => world.getPerson(id)?.name ?? "";

export function tells(world: WorldDb, storyId: number, says: string, more: Pick<DiceRoll, "gives" | "lifts" | "spends" | "settled" | "book" | "stood" | "risen"> = {}): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  const tell: FightTell = { who: "", you: "", says };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, ...more } satisfies DiceRoll });
}

/** Everything that goes with what somebody holds on to somebody else with. */
export const offOf = (on: readonly Given[], g: Given): Lift[] => on.filter((x) => x.personId === g.personId && x.by === g.by && x.source === g.source).map((x) => ({ personId: x.personId, what: x.what, by: x.by, source: x.source }));

/**
 * What something that clings pays to let go, and what goes with it: "The stirge can detach itself by spending 5 feet of
 * its movement." A Darkmantle has a Speed of 0 while it clings and lets go by as many feet all the same, so that Speed
 * is no matter: "On its turn, the darkmantle can detach itself by using 5 feet of movement."
 */
export function detaches(world: WorldDb, storyId: number, person: { id: number; name: string }, g: Given): { lifts: Lift[]; spends?: Spends } {
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    if (!mine) return { problem: `It lets go in a turn of its own.` };
    const has = g.ties === "only" ? DETACH_FEET : feetLeft(left, vitalsNow(world, storyId, person.id).speed);
    return has < DETACH_FEET ? { problem: `it has ${has} feet left this turn, and letting go takes ${DETACH_FEET}.` } : { costs: [], feet: DETACH_FEET };
  });
  return { lifts: offOf(lastingNow(world, storyId), g), ...paid };
}

/** What somebody does to whoever they hold on to, or have inside them (swallow.ts), as their own turn begins or ends. */
export function deals(world: WorldDb, storyId: number, g: Given, part: NonNullable<Given["saps"]>, when: "begins" | "ends"): void {
  const dice = Array.from({ length: part.count }, () => dieOf(g.by, part.sides));
  const feeble = lastingFeeble(lastingNow(world, storyId), g.by);
  const off = feeble ? dieOf(g.by, feebleDie(feeble)) : 0;
  const amount = Math.max(0, dice.reduce((a, b) => a + b, part.plus ?? 0) - off);
  const why = [startsWhy(g.source, dice, part.sides, part.plus, `${nameOf(world, g.by)}'s turn`, when), ...(feeble ? [feebleDamageWhy(feeble, off)] : [])];
  try {
    if (amount > 0) changeHitPoints(world, storyId, { personId: g.personId, action: "damage", amount, kind: part.kind }, { writing: false, why, began: true, from: g.source });
    else tells(world, storyId, `${why.join(" ")} It does ${g.who} no harm.`);
  } catch (err) {
    // Whoever is dead already, or no longer in the scene, takes nothing, and the turn goes on.
    if (!(err instanceof UserError)) throw err;
  }
}

/** The turn of something that clings begins: what that does to whoever it clings to, and whether it stays there. */
export function clingsBegins(world: WorldDb, storyId: number, personId: number): void {
  for (const g of lastingNow(world, storyId).filter((x) => x.by === personId && x.saps && !x.loose)) deals(world, storyId, g, g.saps!, "begins");
  // An enemy that the app plays leaves whoever is down, as it strikes nobody who is, and looks for somebody else.
  const fight = fightNow(world, storyId);
  const me = fight?.fighters.find((f) => f.personId === personId);
  const g = tieOf(lastingNow(world, storyId), personId);
  if (!g || me?.side !== "against" || standingIn(world, storyId, g.personId).standing.state === "up") return;
  const off = g.what === "attached" ? detaches(world, storyId, { id: personId, name: me.name }, g) : { lifts: offOf(lastingNow(world, storyId), g) };
  tells(world, storyId, `${me.name} lets go of ${g.who}.`, off);
}

/** Whether a turn's end has asked this of them already: the turn is passed a second time once a roll of its end was mended. */
function askedAlready(world: WorldDb, storyId: number, g: Given): boolean {
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l.gives?.some((x) => x.what === "choking" && x.personId === g.personId && x.by === g.by && x.source === g.source && (x.amount ?? 0) > 0)) return true;
    if (l.fight) return false;
  }
  return false;
}

/**
 * A turn is about to pass. rules-glossary/rules-definitions/suffocation-hazard: "When a creature runs out of breath or
 * is choking, it gains 1 Exhaustion level at the end of each of its turns." And exhaustion-condition: "You die if your
 * Exhaustion level is 6."
 */
export function chokesAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  for (const personId of [state.turn, ...ledBy(state, state.turn).map((f) => f.personId)]) {
    if (standingIn(world, storyId, personId).standing.state === "dead") continue;
    // However many things keep the air from them, it is one level for the turn.
    const g = lastingNow(world, storyId).find((x) => x.what === "choking" && x.personId === personId);
    if (!g || askedAlready(world, storyId, g)) continue;
    const others = countedConditions(world, storyId, personId).reduce((n, c) => n + (c.id !== undefined && bookCondition(c.name)?.key === "exhaustion" ? bookCondition(c.name)!.level : 0), 0);
    const level = others + chokedLevels(lastingNow(world, storyId), personId) + limbsMissing(lastingNow(world, storyId), personId) + agedLevels(lastingNow(world, storyId), personId) + 1;
    // Whoever the world spares lies there with the last of them, and it goes no further.
    if (level > EXHAUSTION_DIES) continue;
    const dies = level >= EXHAUSTION_DIES;
    const ward = dies ? lastingNow(world, storyId).find((x) => x.what === "deathward" && x.personId === personId) : undefined;
    if (ward) {
      // spells/spell-descriptions/death-ward: "that effect is negated against the target, and the spell ends."
      tells(world, storyId, wardSays(g.who), { lifts: [{ personId, what: "deathward", by: ward.by, source: ward.source }] });
      continue;
    }
    tells(world, storyId, chokesSays(g.who, level - others, dies), { gives: [{ what: "choking", personId, who: g.who, by: g.by, source: g.source, until: "fight", ...(g.upon !== undefined ? { upon: g.upon } : {}), amount: (g.amount ?? 0) + 1 }] });
    if (dies) apart(() => void changeHitPoints(world, storyId, { personId, action: "dead" }, { writing: false, began: true }));
  }
}
