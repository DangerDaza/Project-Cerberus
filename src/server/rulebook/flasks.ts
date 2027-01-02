// What somebody whom the app plays throws out of their pack (docs/rulebook.md R266): acid, alchemist's fire, holy water
// at what it harms, and a net. It is weighed as their blows are, in place of one of which it is thrown, and goes
// through what its button uses.

import type { Attack, DamagePart } from "../../shared/rulebook-attack.ts";
import { FLASKS, NET, OIL, carriedId, flaskIn, throwDc } from "../../shared/rulebook-carried.ts";
import { bindWorth, harmWorth, type Blow } from "../../shared/rulebook-choose.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { BURNS, onFire } from "../../shared/rulebook-fire.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { withPacks } from "../../shared/rulebook-packs.ts";
import { chanceOf, planCheck } from "../../shared/rulebook-play.ts";
import { UserError } from "../errors.ts";
import { stepUp } from "./board.ts";
import { goodsOf } from "./goods.ts";
import { sizedSheet } from "./grapple.ts";
import { keepsDown, type Knows, type Lies } from "./helps.ts";
import { rollLean } from "./lean.ts";
import { cannotSee } from "./sight.ts";
import { useFeature } from "./uses.ts";

/** What each is worth to whoever carries it: it is gone once it is thrown. */
const KEPT: Readonly<Record<string, number>> = { Acid: 1.5, "Alchemist's Fire": 2, "Holy Water": 1.5, [NET]: 0.5 };
const DOES: Readonly<Record<string, readonly DamagePart[]>> = {
  Acid: [{ count: 2, sides: 6, plus: 0, kind: "Acid" }],
  "Alchemist's Fire": [{ ...BURNS, plus: 0 }],
  "Holy Water": [{ count: 2, sides: 8, plus: 0, kind: "Radiant" }],
};

/** What of their turn bears on it. */
export interface Throws {
  /** Whom they could go for, and whoever lies there and would get up again. */
  targets: readonly Fighter[];
  lying: readonly Lies[];
  reaches: (a: Attack, x: number) => boolean;
  /** The blows they would still strike at somebody in the same action, when one of them is given up for it. */
  rest: (x: number) => readonly Blow[];
  sideDeals: number;
  /** What hurting somebody is worth besides: an enemy whose spell holds a friend. */
  loosens: (x: number, blows: readonly Blow[]) => number;
}

export function throwsOf(k: Knows, t: Throws): void {
  const { world, storyId, me } = k;
  const id = me.personId;
  // "When you take the Attack action, you can replace one of your attacks with throwing" it.
  if (!k.free(["attack"])) return;
  const things = withPacks(goodsOf(world, id).things);
  for (const f of FLASKS) {
    // What oil does waits for a fire to come. That is thought of by nobody the app plays.
    if (f.name === OIL || !flaskIn(things, f.name)) continue;
    const aim: Attack = { name: "", reach: "ranged", span: `range ${f.feet} ft.`, bonus: 0, damage: [], rider: "" };
    const throws = (x: number) => (): void => {
      if (!stepUp(world, storyId, id, x, { attack: aim })) throw new UserError("Not within reach.", 409);
      useFeature(world, storyId, { personId: id, action: carriedId(f.name), target: x }, { writing: false });
    };
    const can = (at: Fighter): boolean => t.reaches(aim, at.personId) && !(f.sees && cannotSee(world, storyId, { id, name: me.name }, { id: at.personId, name: at.name }));
    const does = DOES[f.name] ?? [];
    // Whoever lies there gets out of nothing's way.
    for (const l of t.lying) if (keepsDown(does, l) && can(l.at)) k.add({ key: `throw/${f.name}/${l.at.personId}`, takes: "action", worth: l.worth - KEPT[f.name]!, says: `${me.name} sees to it that ${l.at.name} does not get up again.`, run: throws(l.at.personId) });
    for (const at of t.targets) {
      const x = at.personId;
      if (f.name === "Holy Water" && !["Fiend", "Undead"].includes(kindOf(k.sheet(x)) ?? "")) continue;
      if (f.name === NET && (["huge", "gargantuan"].includes(sizedSheet(world, storyId, x).size ?? "medium") || k.lasting.some((g) => g.personId === x && g.what === "restrained"))) continue;
      if (!can(at)) continue;
      const against = f.name === NET ? ["restrained"] : [];
      const plan = planCheck(k.sheet(x), k.conditions(x), {
        kind: "save", ability: "dex", skill: "", tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, against,
        lean: rollLean(world, storyId, x, { kind: "save", ability: "dex", skill: "", against, by: id }),
      });
      const fails = 1 - chanceOf(plan, throwDc(k.sheet(id)));
      const w = k.weigh(x);
      const deals = k.takenOf(does, x);
      const own: Blow[] = deals > 0 ? [{ chance: fails, deals }] : [];
      if (own.length === 0 && f.name !== NET) continue;
      // The fire is on them for as long as nobody puts it out, and putting it out takes somebody's action.
      const burns = f.name === "Alchemist's Fire" && !onFire(k.lasting, x) ? fails * deals * Math.min(k.rounds, 3) * 0.7 : 0;
      const held = f.name === NET ? fails * bindWorth(["restrained"], w, t.sideDeals) : 0;
      const worth = harmWorth(w, [...own, ...t.rest(x)]) + burns + held + t.loosens(x, own) - KEPT[f.name]!;
      k.add({ key: `throw/${f.name}/${x}`, takes: "action", worth, says: f.name === NET ? `${me.name} means to keep ${at.name} where they are, with a net.` : `${me.name} has something in their pack for ${at.name}.`, run: throws(x) });
    }
  }
}
