// A Shield Guardian and whoever wears its amulet (docs/rulebook.md R253). monsters-a-z/shield-guardian: "If the guardian is
// within 60 feet of the amulet's wearer, half of any damage the wearer takes (round up) is transferred to the guardian."
//
// Who wears it is read and not kept: whoever on its side carries an amulet that is named for a guardian, and where nobody
// does, the first of them in the fight's order who casts spells.

import { traitOf } from "../../shared/rulebook-traits.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { apart } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { changeHitPoints, standingNow } from "./full.ts";
import { goodsOf } from "./goods.ts";
import { feetNow } from "./react.ts";
import { sheetIn } from "./shape.ts";
import { linesNow } from "./stance.ts";
import { eventsOf } from "./traits.ts";

const BOUND = "Bound";

/** Whose guardian somebody is in the fight that is on, or nothing where they are none or nobody on their side has its amulet. */
export function wearerOf(world: WorldDb, storyId: number, guardId: number): number | undefined {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const me = fighters.find((f) => f.personId === guardId);
  if (!me || !traitOf(sheetIn(world, storyId, guardId), "bound")) return undefined;
  const others = fighters.filter((f) => f.side === me.side && f.personId !== guardId && !traitOf(sheetIn(world, storyId, f.personId), "bound"));
  const wears = others.find((f) => goodsOf(world, f.personId).things.some((x) => /\bamulet\b/i.test(x.name) && /\bguardian\b/i.test(x.name)));
  return (wears ?? others.find((f) => sheetIn(world, storyId, f.personId).casting))?.personId;
}

/** What takes half of somebody's damage for them now: the guardian they wear the amulet of, alive and near enough. */
export function guardOf(world: WorldDb, storyId: number, wearerId: number): { id: number; name: string; trait: string } | undefined {
  for (const f of fightNow(world, storyId)?.fighters ?? []) {
    if (f.personId === wearerId) continue;
    const bound = traitOf(sheetIn(world, storyId, f.personId), "bound");
    if (!bound || wearerOf(world, storyId, f.personId) !== wearerId || standingNow(world, storyId, f.personId).state === "dead") continue;
    if ((feetNow(world, storyId, f.personId, wearerId) ?? 0) <= bound.does.feet) return { id: f.personId, name: f.name, trait: bound.name };
  }
  return undefined;
}

/** What a guardian still has to take for its wearer since the turn began, in a line each. */
export function settleGuards(world: WorldDb, storyId: number): void {
  for (let n = 0; n < 20; n++) {
    const lines = linesNow(world, storyId);
    const turn: readonly DiceRoll[] = lines.slice(lines.findLastIndex((l) => l.fight) + 1);
    const events = turn.flatMap(eventsOf).flatMap((e) => (e.type === "damage" ? [e] : []));
    const owed = events.flatMap((e) => (e.bound && standingNow(world, storyId, e.bound.to).state !== "dead" ? [{ ...e.bound, who: e.who }] : []));
    const next = owed[events.filter((e) => e.from === BOUND).length];
    if (!next) return;
    try {
      // Of no type, so nothing it has against a kind of damage takes from it.
      apart(() => changeHitPoints(world, storyId, { personId: next.to, action: "damage", amount: next.amount, kind: "" }, { writing: false, began: true, why: [`Half of what ${next.who} takes goes to ${world.getPerson(next.to)?.name ?? "their guardian"}.`], from: BOUND }));
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return;
    }
  }
}
