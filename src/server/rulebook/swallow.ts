// Whoever a monster swallows, in a fight of a world played the Full way (src/shared/rulebook-swallow.ts, docs/rulebook.md
// R234): what it does to them as turns begin and end, and the ways out of it. That it swallows somebody is an action of
// its stat block like any other (acts.ts).
//
// Each is a line of its own, and the app's doing: `began` says so, and "Take it back" passes over it. Climbing out is the
// exception: it is somebody's own move, and comes off like any.

import { engulfed, outCame } from "../../shared/rulebook-engulf.ts";
import { ledBy, type FightState } from "../../shared/rulebook-fight.ts";
import { dealtBy, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { KEEPS_DOWN, outSays, swallowedIn } from "../../shared/rulebook-swallow.ts";
import { feetLeft, type Spends } from "../../shared/rulebook-turn.ts";
import { enclosedIn, goneFrom, takenIn } from "../../shared/rulebook-wards.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsNow } from "./acts.ts";
import { boardNow } from "./board.ts";
import { deals, offOf, tells } from "./clings.ts";
import { apart } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { rollCheckNow, standingIn } from "./full.ts";
import { grab } from "./grapple.ts";
import { keptOff } from "./proof.ts";
import { charge, lastingNow, linesNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";
import { settleAreas } from "./zones.ts";

const nameOf = (world: WorldDb, id: number): string => world.getPerson(id)?.name ?? "";
const stateOf = (world: WorldDb, storyId: number, id: number): string => standingIn(world, storyId, id).standing.state;

/** Everybody who is inside somebody now. */
const allInside = (world: WorldDb, storyId: number): Given[] => lastingNow(world, storyId).filter((g) => g.what === "swallowed");

/** The lines of the turn that is on: what came after it was handed over. */
function linesOfTurn(world: WorldDb, storyId: number): DiceRoll[] {
  const lines = linesNow(world, storyId);
  return lines.slice(lines.findLastIndex((l) => l.fight !== undefined) + 1);
}

/** What goes as somebody comes out of it, and that they lie on the ground then: "exiting with the Prone condition". Where they land is the nearest free square to it (rulebook-board.ts). */
function comesOut(world: WorldDb, storyId: number, g: Given): { lifts: Lift[]; gives?: Given[] } {
  // "the target escapes and enters the nearest unoccupied space": whoever a cube had is on their feet (docs/rulebook.md R235).
  const lies = !engulfed(g) && stateOf(world, storyId, g.personId) !== "dead" && !lastingNow(world, storyId).some((x) => x.what === "prone" && x.personId === g.personId) && !keptOff(world, storyId, g.personId, "prone", g.by);
  return { lifts: offOf(lastingNow(world, storyId), g), ...(lies ? { gives: [{ what: "prone", personId: g.personId, who: g.who, by: g.by, source: g.source, until: "fight" }] } : {}) };
}

function falls(world: WorldDb, storyId: number, g: Given, how: "spat" | "falls"): void {
  tells(world, storyId, engulfed(g) ? outCame(g.who, nameOf(world, g.by), true) : outSays(g.who, nameOf(world, g.by), how), comesOut(world, storyId, g));
  // They may land in a spell's area.
  settleAreas(world, storyId);
}

/**
 * A turn is about to pass: what whoever swallowed somebody does to them as its own turn ends. animals/giant-toad: "the
 * target takes 10 (3d6) Acid damage at the end of each of the toad's turns." And animals/giant-frog: "At the end of the
 * frog's next turn", once, and "If that damage doesn't kill it, the frog disgorges it, causing it to exit Prone."
 */
export function digestsAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  for (const personId of [state.turn, ...ledBy(state, state.turn).map((f) => f.personId)]) {
    for (const g of allInside(world, storyId).filter((x) => x.by === personId && x.digests)) {
      const lines = linesOfTurn(world, storyId);
      // The turn it swallowed them in is not the next one yet.
      if (g.digests!.once && lines.some((l) => l.gives?.some((x) => x.what === "swallowed" && x.personId === g.personId && x.by === g.by))) continue;
      // The turn is passed a second time once a roll of its end was mended.
      if (!lines.some((l) => l.began && l.book?.type === "damage" && l.book.personId === g.personId && l.book.from === g.source)) apart(() => deals(world, storyId, g, g.digests!, "ends"));
      if (!g.digests!.once) continue;
      const now = swallowedIn(lastingNow(world, storyId), g.personId);
      if (now && !now.eaten) falls(world, storyId, now, "spat");
    }
  }
}

/**
 * And whoever is hurt enough from inside. monsters-a-z/behir: "If the behir takes 30 damage or more on a single turn
 * from the swallowed creature, the behir must succeed on a DC 14 Constitution saving throw at the end of that turn or
 * regurgitate the creature". It makes no difference whose turn it is.
 */
export function spitsAtTurnEnd(world: WorldDb, storyId: number): void {
  const all = allInside(world, storyId);
  for (const by of new Set(all.filter((g) => g.spits).map((g) => g.by))) {
    const mine = all.filter((g) => g.by === by);
    const spits = mine.find((g) => g.spits)!.spits!;
    const lines = linesOfTurn(world, storyId);
    if (stateOf(world, storyId, by) !== "up" || lines.some((l) => l.began && l.check?.personId === by && l.label === KEEPS_DOWN)) continue;
    const from = (id: number): number => lines.filter((l) => dealtBy(l) === id).reduce((n, l) => n + takenIn(l, by).reduce((a, b) => a + b, 0), 0);
    if (!mine.some((g) => from(g.personId) >= spits.damage)) continue;
    const out = mine.map((g) => comesOut(world, storyId, g));
    apart(() => {
      try {
        rollCheckNow(
          world,
          storyId,
          { personId: by, kind: "save", ability: "con", dc: spits.dc, label: KEEPS_DOWN },
          {
            writing: false,
            began: true,
            lifts: (success) => (success ? [] : out.flatMap((o) => o.lifts)),
            gives: (success) => (success ? [] : out.flatMap((o) => o.gives ?? [])),
            comes: (success) => (success ? [`${nameOf(world, by)} keeps down what it swallowed.`] : mine.map((g) => outSays(g.who, nameOf(world, by), "spat"))),
          },
        );
      } catch (err) {
        // Whoever is no longer in the scene rolls nothing, and the turn goes on.
        if (!(err instanceof UserError)) throw err;
      }
    });
    settleAreas(world, storyId);
  }
}

/**
 * Whoever is inside somebody that cannot hold them any more, and could not climb out by themselves. It is another shape
 * now, or on another plane; or it is dead, and they lie in there with no strength to move (a choice of the app's, since
 * the book has nobody get at them otherwise).
 */
export function settleSwallows(world: WorldDb, storyId: number): void {
  for (const g of allInside(world, storyId)) {
    const on = lastingNow(world, storyId);
    const holds = actsNow(world, storyId, g.by).some((a) => a.swallows || a.engulfs) && !goneFrom(on, g.by) && !enclosedIn(on, g.by);
    // What a cube had in it is let go as it falls apart.
    if (g.slain ? engulfed(g) || stateOf(world, storyId, g.personId) !== "up" : !holds) falls(world, storyId, g, "falls");
  }
  // Whoever something had in its space by a grip is out of it with the end of that grip, however it came (R235).
  for (const s of boardNow(world, storyId)?.inside ?? []) {
    if (!s.open || s.has || lastingNow(world, storyId).some((g) => g.what === "swept" && g.personId === s.personId && g.by === s.by)) continue;
    tells(world, storyId, outCame(nameOf(world, s.personId), nameOf(world, s.by), true), { lifts: [{ personId: s.personId, what: "swept", by: s.by }] });
    settleAreas(world, storyId);
  }
}

/** What getting out of whoever swallowed them costs somebody, once that one is dead: "can escape from the corpse using 5 feet of movement, exiting with the Prone condition." */
export function climbsOut(world: WorldDb, storyId: number, person: { id: number; name: string }, g: Given): { lifts: Lift[]; gives?: Given[]; spends?: Spends } {
  const from = nameOf(world, g.by);
  if (!g.slain) throw new UserError(`${person.name} is inside ${from}, and there is no way out while it lives.`, 409);
  const feet = g.climbs ?? 0;
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    if (!mine) return { problem: `Climbing out of ${from} takes a turn of their own.` };
    const has = feetLeft(left, vitalsNow(world, storyId, person.id).speed);
    return has < feet ? { problem: `They have ${has} feet left this turn, and climbing out of ${from} takes ${feet}.` } : { costs: [], feet };
  });
  return { ...comesOut(world, storyId, g), ...paid };
}

/** Whoever the app plays climbs out as soon as they can. */
export function climbsByItself(world: WorldDb, storyId: number, personId: number): void {
  const g = swallowedIn(lastingNow(world, storyId), personId);
  if (!g?.slain || fightNow(world, storyId) === null || stateOf(world, storyId, personId) !== "up") return;
  try {
    grab(world, storyId, { personId, targetId: g.by, does: "release" }, { writing: false });
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
  }
}
